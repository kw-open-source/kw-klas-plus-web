package board.parser

import board.Board
import board.Notice
import board.NoticeParser
import board.RowDates
import org.jsoup.Jsoup
import time.NoticeDates
import java.net.URI

class KupisParser(private val board: Board) : NoticeParser {
    private val content = Regex("""/bbs/content/1_(\d+)(?:[;?#].*)?""")

    override fun parse(html: String): List<Notice> = RowDates.collect(board, ::println) { dates ->
        Jsoup.parse(html).select("td.title a[href]").mapNotNull { link ->
            val id = content.matchEntire(link.attr("href"))?.groupValues?.get(1) ?: return@mapNotNull null
            val row = requireNotNull(link.closest("tr"))
            val date = row.select("td.reportDate").text()
            val postedAt = dates.read(id, date, NoticeDates::parseIso) ?: return@mapNotNull null
            Notice(
                boardId = board.boardId,
                id = id,
                title = link.text(),
                url = URI(board.url).resolve("/bbs/content/1_$id").toString(),
                postedAt = postedAt,
                isPinned = row.hasClass("always") || row.selectFirst("td.alwaysNum") != null,
                author = row.select("td.writer").text().ifBlank { null },
                hasAttachment = row.selectFirst("img.addedFile") != null,
                views = row.selectFirst("td.view_cnt")?.text()?.let(::parseCount),
            )
        }
    }
}
