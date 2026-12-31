package board.parser

import board.BoardConfig
import board.Fixtures
import board.NoticeParsers
import board.pageUrl
import java.io.File
import java.time.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith

class InstitutionParserTest {
    private val config = BoardConfig.load(File("config/boards.json").readText())

    @Test
    fun `도서관 상세 주소에서 세션을 제외하고 고정 글과 첨부를 구분한다`() {
        val board = config.board("library")
        assertEquals("https://kupis.kw.ac.kr/bbs/list/1?pn=2", board.pageUrl(2))
        val items = NoticeParsers.create(board).parse(Fixtures.read("library/page1.html"))
        assertEquals(listOf("29845", "29743"), items.map { it.id })
        assertEquals("https://kupis.kw.ac.kr/bbs/content/1_29845", items.first().url)
        assertEquals("공휴일에 따른 자료실 휴실 안내", items.first().title)
        assertEquals("중앙도서관", items.first().author)
        assertEquals(listOf(true, false), items.map { it.isPinned })
        assertEquals(listOf(false, true), items.map { it.hasAttachment })
    }

    @Test
    fun `기숙사 고정 글과 일반 글을 합치고 본문 이미지는 첨부에서 제외한다`() {
        val parser = NoticeParsers.create(config.board("dorm"))
        val items = parser.parse(Fixtures.read("dorm/page1.json"))
        assertEquals(listOf("9029", "9014", "8983"), items.map { it.id })
        assertEquals(listOf(true, true, false), items.map { it.isPinned })
        assertEquals(listOf(false, true, false), items.map { it.hasAttachment })
        assertEquals("2027년 1월 행복기숙사(빛솔재) 현장점호 안내", items.first().title)
        assertEquals(LocalDate.of(2026, 12, 28), items.first().postedAt)
        assertEquals(206, items.first().views)
        val url = "https://kw.happydorm.or.kr/bbs/getBbsWriteView.do?seq=9029&bbs_locgbn=KW&bbs_id=notice&sType=&sWord=&pPage=1"
        assertEquals(url, items.first().url)
    }

    @Test
    fun `기숙사 빈 페이지와 잘못된 응답을 구분한다`() {
        val parser = NoticeParsers.create(config.board("dorm"))
        assertEquals(emptyList(), parser.parse("""{"root":[{"list":[]}]}"""))
        assertFailsWith<IllegalArgumentException> { parser.parse("""{"root":[]}""") }
    }
}
