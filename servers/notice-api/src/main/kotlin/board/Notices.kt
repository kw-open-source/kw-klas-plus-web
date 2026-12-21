package board

// 같은 글이 고정 공지와 일반 목록에 함께 나오면 일반 글로 본다. 페이지 넘김은 일반 글로 멈출 곳을 정하기 때문이다.
fun List<Notice>.mergeDuplicates(): List<Notice> = groupBy { it.id }.values.map { same ->
    val first = same.first()
    val source = if (same.all { it.source == first.source }) first.source else NoticeSource.UNKNOWN
    first.copy(isPinned = same.all { it.isPinned }, source = source)
}
