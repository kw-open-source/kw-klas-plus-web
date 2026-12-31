package board.parser

import board.Board
import board.Notice
import board.NoticeParser
import board.RowDates
import board.mergeDuplicates
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import time.NoticeDates
import java.net.URI

class HappyDormParser(private val board: Board) : NoticeParser {
    override fun parse(html: String): List<Notice> = RowDates.collect(board, ::println) { dates ->
        val roots = Json.parseToJsonElement(html).jsonObject.getValue("root").jsonArray
        val root = requireNotNull(roots.singleOrNull()) { "기숙사 목록 응답 형식이 올바르지 않습니다" }.jsonObject
        val pinned = root["topList"]?.jsonArray.orEmpty()
        val regular = root.getValue("list").jsonArray
        (pinned + regular).mapNotNull { item ->
            val row = item.jsonObject
            val id = row.getValue("seq").jsonPrimitive.content.toLong().toString()
            val postedAt = dates.read(id, row.text("regdate").orEmpty(), NoticeDates::parseIso) ?: return@mapNotNull null
            val path = "/bbs/getBbsWriteView.do?seq=$id&bbs_locgbn=KW&bbs_id=notice&sType=&sWord=&pPage=1"
            Notice(
                boardId = board.boardId,
                id = id,
                title = requireNotNull(row.text("subject")),
                url = URI(board.url).resolve(path).toString(),
                postedAt = postedAt,
                isPinned = row.text("topflag") == "Y",
                author = row.text("regname"),
                hasAttachment = (1..5).any { row.text("file_name$it") != null && row.text("file_view_flag$it") == "N" },
                views = row.text("visitcnt")?.let(::parseCount),
            )
        }.mergeDuplicates()
    }

    private fun JsonObject.text(key: String): String? = get(key)?.jsonPrimitive?.contentOrNull?.trim()?.ifEmpty { null }
}
