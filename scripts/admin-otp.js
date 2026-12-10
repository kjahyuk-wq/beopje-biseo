/**
 * 관리자 2단계 인증 열쇠 만들기 — npm run admin-otp
 *   새 열쇠를 화면에 보여 준다. 저장은 사람이 직접 한다(이 스크립트는 .env를 고치지 않는다).
 *   1) .env 에 ADMIN_OTP_SECRET=<열쇠> 를 넣고 서버를 다시 켠다
 *   2) 관리자 휴대폰의 인증 앱(구글 OTP, 마이크로소프트 인증 앱 등)에서 ‘설정 키 입력’으로 같은 열쇠를 넣는다(시간 기반)
 *   3) 관리자 화면에서 암호와 함께 앱에 뜬 6자리 숫자를 넣는다
 * 열쇠는 암호와 같으므로 문서·메신저에 남기지 않는다.
 */
import { newOtpSecret, totp } from '../src/security.js';

const { secret, uri } = newOtpSecret();
console.log('새 2단계 인증 열쇠를 만들었습니다.\n');
console.log(`  열쇠: ${secret.match(/.{1,4}/g).join(' ')}`);
console.log(`  .env 에 넣을 줄: ADMIN_OTP_SECRET=${secret}\n`);
console.log('휴대폰 인증 앱 → 계정 추가 → ‘설정 키 입력’ → 계정 이름 “법제비서 관리자”, 키는 위 열쇠, 종류는 ‘시간 기반’');
console.log(`(QR을 만드는 도구가 있으면 이 주소를 써도 됩니다: ${uri})\n`);
console.log(`확인용 — 지금 앱에 뜰 숫자: ${totp(secret)} (30초마다 바뀜)`);
console.log('열쇠는 암호와 같습니다. 문서나 메신저에 남기지 마세요.');
