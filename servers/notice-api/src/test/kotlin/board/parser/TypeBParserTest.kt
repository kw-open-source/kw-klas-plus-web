package board.parser

import board.BoardKind
import board.BoardType
import board.Fixtures
import board.Notice
import board.NoticeSource
import board.testBoard
import java.time.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class TypeBParserTest {
    private fun parse(boardId: String, url: String, page: Int, siteType: String?, kind: BoardKind = BoardKind.DEPARTMENT) =
        TypeBParser(testBoard(boardId, BoardType.TYPE_B, url, kind = kind, siteType = siteType))
            .parse(Fixtures.read("$boardId/page$page.html"))

    private val ce = "https://ce.kw.ac.kr/department_office/lecture.php"
    private val aicon = "https://aicon.kw.ac.kr/administration/notice.php"

    @Test
    fun `ico_nt 이미지로 고정 공지를 구분하고 상세 주소에 site_type을 붙인다`() {
        val notices = parse("ce", ce, 1, siteType = "2")
        assertEquals(10, notices.size)
        assertEquals(9, notices.count { it.isPinned })
        assertEquals(
            Notice(
                boardId = "ce",
                id = "3329",
                title = "★[공지] 컴퓨터정보공학부는 ‘타학과 전공인정 지정과목’ 신규 안내",
                url = "$ce?admin_mode=read&no=3329&site_type=2",
                postedAt = LocalDate.of(2026, 8, 13),
                isPinned = true,
                views = 696,
            ),
            notices.first(),
        )
    }

    @Test
    fun `2페이지에는 고정 공지가 반복되지 않는다`() {
        val notices = parse("ce", ce, 2, siteType = "2")
        assertEquals(10, notices.size)
        assertTrue(notices.none { it.isPinned })
        assertEquals("3571", notices.first().id)
    }

    @Test
    fun `aicon은 학과명 접두어를 빼고 학과 게시판과 같은 no를 쓴다`() {
        val notices = parse("aicon", aicon, 1, siteType = "", kind = BoardKind.COLLEGE)
        val fromIc = notices.single { it.id == "3603" }
        assertEquals("[쎄트렉아이] 2026년 12월 신입 채용, SI Future-Ship 모집 (12/7~12/20)", fromIc.title)
        assertEquals("$aicon?admin_mode=read&no=3603", fromIc.url)
        assertEquals(NoticeSource.DEPARTMENT, fromIc.source)
        assertEquals(NoticeSource.COLLEGE, notices.single { it.id == "3616" }.source)
        val page2 = parse("aicon", aicon, 2, siteType = "", kind = BoardKind.COLLEGE)
        val byId = (notices + page2).associateBy { it.id }
        listOf("3594", "3593", "3592").forEach { assertEquals(NoticeSource.DEPARTMENT, byId.getValue(it).source) }

        val ceNotice = parse("ce", ce, 1, siteType = "2").single { it.id == "3596" }
        assertEquals(ceNotice.title, notices.single { it.id == "3596" }.title)
    }

    @Test
    fun `aicon 출처 배지와 목록 구조가 예상과 다르면 확인되지 않은 글로 표시한다`() {
        val board = testBoard("aicon", BoardType.TYPE_B, aicon, kind = BoardKind.COLLEGE)
        val html = Fixtures.read("aicon/page1.html")
            .replace("university u3", "department u3")
            .replace("<span class=\"org\"></span>", "<span class=\"changed\"></span>")
        val notices = TypeBParser(board, log = {}).parse(html).associateBy { it.id }
        assertEquals(NoticeSource.UNKNOWN, notices.getValue("3603").source)
        assertEquals(NoticeSource.UNKNOWN, notices.getValue("3616").source)
    }

    @Test
    fun `B' 게시판은 span notice로 고정 공지를 구분하고 site_type이 없다`() {
        val url = "https://sports.kw.ac.kr/community/notice.php"
        val notices = parse("sports", url, 1, siteType = null)
        assertEquals(10, notices.size)
        assertEquals(5, notices.count { it.isPinned })
        val first = notices.first()
        assertEquals("68", first.id)
        assertEquals("2026학년도 2학기 성적우수 및 프론티어장학금 신청 안내", first.title)
        assertEquals("$url?admin_mode=read&no=68", first.url)
        assertEquals(LocalDate.of(2026, 5, 27), first.postedAt)
        assertEquals(655, first.views)
    }

    @Test
    fun `B' 게시판은 clip 아이콘으로 첨부를 표시한다`() {
        val notices = parse("sports", "https://sports.kw.ac.kr/community/notice.php", 1, siteType = null)
        assertEquals(true, notices.single { it.id == "68" }.hasAttachment)
        assertEquals(false, notices.single { it.id == "67" }.hasAttachment)
    }

    @Test
    fun `화학공학과는 고정 공지 없이 읽는다`() {
        val notices = parse("chemng", "https://chemng.kw.ac.kr/community/notice.php", 1, siteType = null)
        assertEquals(10, notices.size)
        assertTrue(notices.none { it.isPinned })
        assertEquals("79", notices.first().id)
        assertEquals(LocalDate.of(2026, 11, 17), notices.first().postedAt)
    }

    @Test
    fun `모든 B 유형 게시판의 1페이지와 남겨 둔 2페이지를 읽는다`() {
        val boards = listOf(
            Triple("cni", "https://cni.kw.ac.kr/department_office/lecture.php", "7"),
            Triple("ce", ce, "2"),
            Triple("cs", "https://cs.kw.ac.kr/department_office/lecture.php", "3"),
            Triple("ic", "https://ic.kw.ac.kr/department_office/lecture.php", "4"),
            Triple("aicon", aicon, ""),
            Triple("chemng", "https://chemng.kw.ac.kr/community/notice.php", null),
            Triple("sports", "https://sports.kw.ac.kr/community/notice.php", null),
        )
        boards.forEach { (boardId, url, siteType) ->
            val pages = if (boardId in setOf("chemng", "sports")) listOf(1) else listOf(1, 2)
            pages.forEach { page ->
                val notices = parse(boardId, url, page, siteType)
                assertTrue(notices.size >= 9, "$boardId $page: ${notices.size}")
                notices.forEach {
                    assertTrue(it.title.isNotBlank() && "학부</span>" !in it.title, "$boardId: ${it.title}")
                    assertTrue(it.views != null && it.author == null && it.modifiedAt == null, "$boardId ${it.id}")
                    assertEquals(if (boardId == "sports") it.hasAttachment != null else it.hasAttachment == null, true, "$boardId ${it.id}")
                }
            }
        }
    }

    @Test
    fun `날짜를 읽지 못한 글만 로그에 남기고 건너뛴다`() {
        val logs = mutableListOf<String>()
        val html = """
            <table><tbody>
              <tr><td><a href="?admin_mode=read&no=1">가</a></td><td class="w_date">0000-00-00</td></tr>
              <tr><td><a href="?admin_mode=read&no=2">나</a></td><td class="w_date">2026-12-20</td></tr>
            </tbody></table>
        """.trimIndent()
        val notices = TypeBParser(testBoard("ce", BoardType.TYPE_B, ce), log = { logs += it }).parse(html)
        assertEquals(listOf("2"), notices.map { it.id })
        assertEquals(listOf("ce: 글 1의 날짜(0000-00-00)를 읽지 못해 건너뜀"), logs)
    }
}
