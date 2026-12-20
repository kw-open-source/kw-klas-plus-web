package board.parser

import board.BoardType
import board.Fixtures
import board.Notice
import board.testBoard
import java.time.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class ChemCmsParserTest {
    private val parser = ChemCmsParser(testBoard("chem", BoardType.CHEM_CMS, "https://chem.kw.ac.kr/board/department"))

    @Test
    fun `idx를 ID로, YY_MM_DD 작성일을 날짜로 읽는다`() {
        val notices = parser.parse(Fixtures.read("chem/page1.html"))
        assertEquals(10, notices.size)
        assertEquals(
            Notice(
                boardId = "chem",
                id = "18",
                title = "외국계기업과 함께하는 위셋 글로벌 멘토링 참여자 모집 안내",
                url = "https://chem.kw.ac.kr/kor/board/department?viewMode=view&idx=18",
                postedAt = LocalDate.of(2024, 2, 12),
                isPinned = false,
                author = "관리자",
                views = 4347,
            ),
            notices.first(),
        )
    }

    @Test
    fun `2페이지를 읽는다`() {
        assertEquals(listOf("6", "5"), parser.parse(Fixtures.read("chem/page2.html")).map { it.id })
    }

    @Test
    fun `날짜를 읽지 못한 글만 로그에 남기고 건너뛴다`() {
        val logs = mutableListOf<String>()
        val html = """
            <div id="sb-list"><table><tbody>
              <tr><td class="sbj"><a href="/kor/board/department?viewMode=view&idx=1">가</a></td><td class="date">00.00.00</td></tr>
              <tr><td class="sbj"><a href="/kor/board/department?viewMode=view&idx=2">나</a></td><td class="date">26.12.20</td></tr>
            </tbody></table></div>
        """.trimIndent()
        val notices = ChemCmsParser(testBoard("chem", BoardType.CHEM_CMS, "https://chem.kw.ac.kr/board/department"), log = { logs += it })
            .parse(html)
        assertEquals(listOf("2"), notices.map { it.id })
        assertTrue(logs.single().startsWith("chem: 글 1의 날짜(00.00.00)"), "$logs")
    }
}
