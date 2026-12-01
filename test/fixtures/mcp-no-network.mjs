// test/mcp.test.js 가 MCP 서버를 띄울 때 먼저 불러온다 — 실제 인터넷 호출을 막고, 인증키가 든 주소를 오류 글에 넣어 가리는지 본다
globalThis.fetch = async (url) => { throw new Error(`연결 실패(시험): ${String(url)}`); };
