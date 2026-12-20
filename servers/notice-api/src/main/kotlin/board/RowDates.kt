package board

import java.time.DateTimeException
import java.time.LocalDate

// 등록일이 0000-00-00인 글처럼 날짜가 잘못된 행 하나 때문에 페이지 전체를 버리지 않도록 그 행만 건너뛴다.
// 다만 모든 행을 건너뛰면 빈 페이지로 보여 backfill이 게시판 끝으로 판단하므로, 그때는 구조가 바뀐 것으로 보고 실패시킨다.
class RowDates private constructor(private val board: Board, private val log: (String) -> Unit) {
    private var skipped = 0

    fun read(id: String, text: String, parse: (String) -> LocalDate): LocalDate? = try {
        parse(text)
    } catch (e: DateTimeException) {
        skip(id, text)
    } catch (e: IllegalArgumentException) {
        skip(id, text)
    }

    private fun skip(id: String, text: String): LocalDate? {
        skipped++
        log("${board.boardId}: 글 ${id}의 날짜(${text.trim().take(MAX_LOGGED_LENGTH)})를 읽지 못해 건너뜀")
        return null
    }

    companion object {
        private const val MAX_LOGGED_LENGTH = 40

        fun collect(board: Board, log: (String) -> Unit, rows: (RowDates) -> List<Notice>): List<Notice> {
            val dates = RowDates(board, log)
            val notices = rows(dates)
            require(notices.isNotEmpty() || dates.skipped == 0) { "날짜를 읽은 글이 없습니다(건너뜀 ${dates.skipped}건)" }
            return notices
        }
    }
}
