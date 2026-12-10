// Мини-QR на ссылку в КП: векторный, поэтому чёткий и на экране, и в печати.
import qrcode from 'qrcode-generator';

export default function OfferQr({ url, label }: { url: string; label: string }) {
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const size = qr.getModuleCount();
  let path = '';
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      if (qr.isDark(row, col)) path += `M${col} ${row}h1v1h-1z`;
    }
  }
  return (
    <svg
      className="offer-qr"
      viewBox={`-1 -1 ${size + 2} ${size + 2}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={label}
    >
      <rect x={-1} y={-1} width={size + 2} height={size + 2} fill="#fff" />
      <path d={path} fill="#151515" />
    </svg>
  );
}
