package board.parser

import board.AICON_BOARD_ID
import board.Board
import board.Notice
import board.NoticeParser
import board.NoticeSource
import board.RowDates
import board.mergeDuplicates
import org.jsoup.Jsoup
import org.jsoup.nodes.Element
import time.NoticeDates

class TypeBParser(private val board: Board, private val log: (String) -> Unit = ::println) : NoticeParser {
    private val no = Regex("""[?&]admin_mode=read&no=(\d+)""")
    private val siteTypeParam = board.siteType?.takeIf { it.isNotEmpty() }?.let { "&site_type=$it" } ?: ""

    override fun parse(html: String): List<Notice> = RowDates.collect(board, log) { dates ->
        Jsoup.parse(html).select("tbody tr").mapNotNull { row ->
            val link = row.selectFirst("a[href*=admin_mode=read]") ?: return@mapNotNull null
            val id = no.find(link.attr("href"))?.groupValues?.get(1) ?: return@mapNotNull null
            val date = row.selectFirst("td.w_date, td.date")?.text() ?: return@mapNotNull null
            val postedAt = dates.read(id, date, NoticeDates::parseIso) ?: return@mapNotNull null
            val source = if (board.boardId == AICON_BOARD_ID) {
                classify(link).also {
                    if (it == NoticeSource.UNKNOWN) log("${board.boardId}: 글 $id 출처 확인 불가")
                }
            } else {
                null
            }
            link.select("span.university").remove()
            // 첨부 표시는 제목 칸이 td.title인 B' 게시판(스포츠융합과학과)에만 있다.
            val titleCell = row.selectFirst("td.title")
            Notice(
                boardId = board.boardId,
                id = id,
                title = link.text(),
                url = "${board.url}?admin_mode=read&no=$id$siteTypeParam",
                postedAt = postedAt,
                isPinned = row.selectFirst("img[src*=ico_nt], span.notice") != null,
                source = source,
                hasAttachment = titleCell?.let { it.selectFirst("img[src*=clip_icon]") != null },
                views = row.select("td.w_cell, td.hit").lastOrNull()?.text()?.let(::parseCount),
            )
        }.mergeDuplicates()
    }

    private fun classify(link: Element): NoticeSource {
        val badge = link.children().singleOrNull()
        if (badge != null && badge.tagName() == "span" && badge.hasClass("university") &&
            DEPARTMENT_BADGES.any { (css, name) -> badge.hasClass(css) && badge.text() == name }
        ) {
            return NoticeSource.DEPARTMENT
        }

        // 원본 목록은 자체 공지를 빈 org 표시와 별도 태그 없는 제목으로 렌더링한다.
        val marker = link.nextElementSibling()
        if (link.parent()?.hasClass("subject") == true && link.closest("table.board-list") != null &&
            link.childrenSize() == 0 && link.ownText().isNotBlank() && marker?.tagName() == "span" && marker.classNames() == setOf("org") &&
            marker.childrenSize() == 0 && marker.text().isBlank() && marker.nextElementSibling() == null
        ) {
            return NoticeSource.COLLEGE
        }
        return NoticeSource.UNKNOWN
    }

    private companion object {
        val DEPARTMENT_BADGES = mapOf(
            "u1" to "컴퓨터정보공학부",
            "u2" to "소프트웨어학부",
            "u3" to "정보융합학부",
            "u4" to "로봇학부",
        )
    }
}
