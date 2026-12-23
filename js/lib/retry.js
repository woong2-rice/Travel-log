// 로그인 직후에는 새 로그인 토큰이 잠깐 거부될 수 있다(서버끼리 시계가 조금 다를 때, PGRST303). 잠시 뒤 다시 시도한다.
const isTokenRefused = (err) => err?.code === 'PGRST303' || err?.status === 401;

export async function retryWhenTokenRefused(task, { waits = [1200, 2500], sleep = (ms) => new Promise((r) => { setTimeout(r, ms); }) } = {}) {
  for (let i = 0; ; i += 1) {
    try { return await task(); } catch (err) {
      if (i >= waits.length || !isTokenRefused(err)) throw err;
      await sleep(waits[i]);
    }
  }
}
