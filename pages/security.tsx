import Head from 'next/head';
import { useRef } from 'react';
import { SiteHeader, SiteFooter } from '../components/landing/SiteChrome';
import agent from '../components/agent/Agent.module.css';
import { useInView } from 'framer-motion';
import l from '../components/landing/Landing.module.css';
import s from '../components/landing/Security.module.css';
const cards = [
  [
    '내 기기',
    '로그인 정보',
    '로그아웃하거나 앱 데이터를 지워 기기에 남은 정보를 정리할 수 있어요.',
  ],
  [
    'KLAS+ 서버',
    'AI 대화',
    '대화를 이어갈 수 있도록 최대 1년 보관해요. 마지막 활동 후 30일이 지나면 자동으로 지워요.',
  ],
  [
    'KLAS+ 서버',
    '이용 기록',
    '서비스를 개선하기 위해 분석 정보를 최대 1년 보관해요. 그 전에 삭제를 요청할 수도 있어요.',
  ],
];
const questions = [
  [
    '모바일 학생증을 만들 때는 어디로 보내나요?',
    '중앙도서관에서 본인을 확인할 수 있도록 학번과 도서관 비밀번호, 전화번호를 학교 중앙도서관 서버로 보내요.',
  ],
  [
    '앱을 지우면 AI 대화도 사라지나요?',
    '앱을 지워도 서버에는 대화가 남아요. AI 대화 목록에서 대화를 삭제하면 KLAS+ 서버에서도 해당 대화를 지워요. 외부 서비스에 보낸 정보까지 지우려면 이메일로 문의해 주세요.',
  ],
  [
    '개인정보를 확인하거나 지우려면 어떻게 하나요?',
    '이용한 기능과 요청 내용을 이메일로 보내주세요. 본인 확인 방법을 답장으로 안내할게요. 비밀번호와 인증번호는 보내지 마세요.',
  ],
];
function Login() {
  return (
    <>
      <g stroke="#dedee4" strokeWidth="2" fill="none" strokeLinejoin="round">
        <rect x="39" y="51" width="46" height="78" rx="10" />
        <path d="M55 120h14M56 59h12" />
        <path d="M304 77l34-23 34 23zM305 119h66M310 112h56M316 83v23m14-23v23m16-23v23m14-23v23" />
        <path d="M85 94H300" opacity=".3" />
        {[0, 1, 2].map((i) => (
          <rect
            key={i}
            x="96"
            y="89"
            width="14"
            height="10"
            rx="3"
            fill="#ff889b"
            stroke="none"
            className={s.packet}
            style={{ animationDelay: i * 0.32 + 's' }}
          />
        ))}
      </g>
      <text x="62" y="97" className={s.red}>
        K+
      </text>
      <text x="196" y="55">
        직접 통신 · HTTPS
      </text>
      <circle cx="196" cy="94" r="20" fill="#ac3546" />
      <path
        d="M190 92v-5a6 6 0 0 1 12 0v5"
        stroke="white"
        fill="none"
        strokeWidth="2"
      />
      <rect x="187" y="91" width="18" height="13" fill="white" rx="3" />
      <text x="62" y="156">
        내 기기
      </text>
      <text x="338" y="156">
        광운대 KLAS
      </text>
    </>
  );
}
function Vault() {
  return (
    <>
      <rect
        x="62"
        y="25"
        width="276"
        height="53"
        rx="13"
        fill="#29292e"
        stroke="#ffffff24"
      />
      <text
        x="200"
        y="57"
        className={s.first}
        style={{ font: '18px monospace' }}
      >
        7a93 c12f 88db 6e05
      </text>
      <text x="200" y="57" className={s.second}>
        password1234!
      </text>
      <g transform="translate(0 37)">
        <path
          className={s.shackle}
          d="M184 95V80a16 16 0 0 1 32 0v15"
          stroke="#eee"
          strokeWidth="6"
          fill="none"
        />
        <rect x="174" y="87" width="52" height="39" rx="9" fill="#ad3145" />
        <circle cx="200" cy="106" r="5" fill="#141416" />
        <g
          className={s.key}
          fill="none"
          stroke="#ff99a8"
          strokeWidth="5"
          strokeLinecap="round"
        >
          <circle cx="109" cy="106" r="12" />
          <path d="M121 106h48m-6 0v8m-12-8v6" />
        </g>
      </g>
      <text x="200" y="190" className={s.first}>
        암호화한 로그인 정보
      </text>
      <text x="200" y="190" className={s.second}>
        키로 잠금을 풀면 읽을 수 있어요
      </text>
      <text x="200" y="229" className={s.mono}>
        iOS Keychain · Android Keystore
      </text>
    </>
  );
}
function Chat() {
  return (
    <div className={s.chat}>
      <div className={agent.user}>
        <div className={agent.bubble}>
          <div className={agent.userMessageBody}>
            오늘 수업 중에 과제가 있는 과목은?
          </div>
        </div>
      </div>
      <div className={s.lookup}>
        <span>✓</span> 시간표와 과제 목록 확인
      </div>
      <div className={s.answer}>
        오늘 수업 중에는 <b>자료구조</b>에<br />
        제출할 과제가 있어요.
      </div>
      <div className={s.composer} aria-hidden="true">
        <span>＋</span>무엇이든 요청하세요<span>↑</span>
      </div>
    </div>
  );
}
function HashFrame({ on }: { on: boolean }) {
  const hex = on
    ? 'd740fe5c165fa0c6e7b626745532e0ad0d237bba9c1f836b43b78c6df6f7f644'
    : '134b9f57ada6248342c709a18111b96516e36524d4820447998730b3ac163b6b';

  return (
    <g className={on ? s.second : s.first}>
      <text x="102" y="82">
        예시 학번
      </text>
      <text x="102" y="124" style={{ font: 'bold 23px monospace' }}>
        202600000<tspan className={s.red}>{on ? 2 : 1}</tspan>
      </text>
      <text x="102" y="159" className={s.mono}>
        SHA-256 →
      </text>
      {Array.from(hex, (v, i) => (
        <rect
          key={i}
          x={231 + (i % 8) * 17}
          y={42 + Math.floor(i / 8) * 17}
          width="14"
          height="14"
          rx="3"

          style={{
            fill: [
              '#48212c',
              '#7d243b',
              '#ac324e',
              '#d94b66',
              '#fc7791',
              '#ffbdc8',
            ][Math.floor((parseInt(v, 16) * 6) / 16)],
          }}
        />
      ))}
      <text x="297" y="203" className={s.mono}>
        {hex.slice(0, 12)}…
      </text>
    </g>
  );
}
function Hash() {
  return (
    <>
      <HashFrame on={false} />
      <HashFrame on={true} />
    </>
  );
}
const stories = [
  {
    label: '로그인과 학사 정보 조회',
    title: '앱이 학교 KLAS와 직접 통신해요',
    body: '앱은 로그인 정보를 암호화된 연결로 별도 자체 서버를 거치지 않고 학교 공식 KLAS에 직접 보내요. 로그인한 뒤 학사 정보를 조회할 때도 사용자의 기기에서 학교 KLAS에 직접 요청해요.',
    Graphic: Login,
  },
  {
    label: '자동 로그인',
    title: '기기 안에서 로그인 정보를 보호해요',
    body: 'iPhone은 Keychain이라는 보안 저장소에 로그인 정보를 보관해요. Android는 Keystore에서 관리하는 키로 로그인 정보를 암호화해요. 암호화한 정보는 해당 키로 잠금을 풀어야 다시 읽을 수 있어요.',
    Graphic: Vault,
  },
  {
    label: 'KLAS AI',
    title: '질문에 따라 함께 보내는 정보가 달라요',
    body: 'KLAS AI는 질문에 따라 시간표와 과제 목록 등을 조회해요. 질문과 첨부파일, 조회 결과는 KLAS+ AI 서버를 거쳐 OpenAI 서버로 전송돼요. KLAS+는 각 도구의 조회 결과를 따로 저장하지 않고, 최종 답변만 저장해요.',
    Graphic: Chat,
  },
  {
    label: '이용 분석',
    title: '학번 한 자리만 바꿔도 해시값은 크게 달라져요',
    body: '서버는 서비스 개선을 위해 방문과 클릭 기록 등 사용 데이터를 수집해요. 학번을 되돌릴 수 없는 일정한 길이의 값으로 바꿔 사용자 식별값으로 활용해요. 민감한 개인정보는 마스킹처리되어 기록되며, 개인을 특정할 수 없어요.',
    Graphic: Hash,
  },
];
function Story({ story }: { story: (typeof stories)[number] }) {
  const figure = useRef<HTMLElement>(null);
  const visible = useInView(figure);
  const { Graphic, label, title, body } = story;
  return (
    <section className={s.story}>
      <div>
        <strong>{label}</strong>
        <h2>{title}</h2>
        <p>{body}</p>
      </div>
      <figure ref={figure} data-visible={visible}>
        {Graphic === Chat ? (
          <Chat />
        ) : (
          <svg
            viewBox={Graphic === Login ? '0 -23 400 254' : '0 0 400 254'}
            role="img"
            aria-label={label + ' 과정 예시'}
          >
            <Graphic />
          </svg>
        )}
      </figure>
    </section>
  );
}
export default function Security() {
  const hero = useRef<HTMLElement>(null);
  const visible = useInView(hero);
  return (
    <div className={l.site + ' ' + s.shell} lang="ko">
      <Head>
        <title>내 정보를 지키는 방법 | KLAS+</title>
      </Head>
      <SiteHeader />
      <main className={s.page}>
        <section ref={hero} data-visible={visible} className={s.intro}>
          <div className={s.cipher} aria-hidden="true">
            {[
              '@%}!^~|+*<#{)&=$]>!{_})^*&',
              '+@!$%|^#~*&]})(<=>[%}%!*@#',
              '%$#*!+|{}[&<>()=&^%$#*!+@',
              '{_})^*&(%$+@#|<>+@!$%|^#~',
            ].map((line) => (
              <span key={line}>{line.repeat(12)}</span>
            ))}
          </div>
          <div>
            <strong>KLAS+ 보안</strong>
            <h1>
              내 정보는 어디로 가고
              <br />
              어떻게 보호할까요?
            </h1>
            <a href="#flow">로그인부터 살펴보기 ↓</a>
          </div>
        </section>
        <div id="flow" className={s.content}>
          {stories.map((story) => (
            <Story story={story} key={story.label} />
          ))}
        </div>
        <section id="storage">
          <div>
            <h2>얼마나 보관하고 어떻게 지우나요?</h2>
            <div className={s.cards}>
              {cards.map(([where, title, text]) => (
                <article key={title}>
                  <small>{where}</small>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </article>
              ))}
            </div>
            <a href="/privacy">개인정보 처리방침 보기 ›</a>
          </div>
        </section>
        <section id="questions">
          <div>
            <h2>자주 묻는 질문</h2>
            {questions.map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
            <a href="mailto:hey@yuntae.in">이메일로 문의하기 ↗</a>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
