package board.parser

import board.Board
import board.Notice
import board.NoticeParser
import board.RowDates
import org.jsoup.Jsoup
import org.jsoup.parser.Parser
import time.NoticeDates

class WixRssParser(private val board: Board, private val log: (String) -> Unit = ::println) : NoticeParser {
    override fun parse(html: String): List<Notice> = RowDates.collect(board, log) { dates ->
        Jsoup.parse(html, Parser.xmlParser()).select("item").mapNotNull { item ->
            if (item.select("category").none { it.text() == NOTICE_CATEGORY }) return@mapNotNull null
            val id = item.selectFirst("guid")?.text() ?: return@mapNotNull null
            val pubDate = item.selectFirst("pubDate")?.text() ?: return@mapNotNull null
            val postedAt = dates.read(id, pubDate, NoticeDates::parseRfc822) ?: return@mapNotNull null
            Notice(
                boardId = board.boardId,
                id = id,
                title = Parser.unescapeEntities(item.selectFirst("title")?.text().orEmpty(), false).trim(),
                url = item.selectFirst("link")?.text() ?: return@mapNotNull null,
                postedAt = postedAt,
                isPinned = false,
            )
        }
    }

    private companion object {
        const val NOTICE_CATEGORY = "공지"
    }
}
