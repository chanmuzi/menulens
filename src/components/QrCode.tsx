/** QR 코드(SVG). 링크 한 줄을 오류 정정 M 으로 그린다. 둘레에 네 칸 여백(조용한 영역)을 둔다 */
import qrcode from 'qrcode-generator';

type Props = { readonly text: string; readonly size: number; readonly label: string };
const QUIET = 4;

export const QrCode = ({ text, size, label }: Props) => {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const cells: string[] = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) cells.push(`M${c + QUIET} ${r + QUIET}h1v1h-1z`);
  const side = n + QUIET * 2;
  return (
    <svg role="img" aria-label={label} width={size} height={size} viewBox={`0 0 ${side} ${side}`} shapeRendering="crispEdges" style={{ background: '#fff', border: '2px solid var(--ink)' }}>
      <path d={cells.join('')} fill="#000" />
    </svg>
  );
};
