import * as React from 'react'

/**
 * Standard ISO/IEC 15417 Code 128 bar/space module widths (each 6 digits sums to 11;
 * index 106 is the 7-element Stop pattern summing to 13).
 */
const CODE128_PATTERNS: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312',
  '132212', '221213', '221312', '231212', '112232', '122132', '122231', '113222',
  '123122', '123221', '223211', '221132', '221231', '213212', '223112', '312131',
  '311222', '321122', '321221', '312212', '322112', '322211', '212123', '212321',
  '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121',
  '313121', '211331', '231131', '213113', '213311', '213131', '311123', '311321',
  '331121', '312113', '312311', '332111', '314111', '221411', '431111', '111224',
  '111422', '121124', '121421', '141122', '141221', '112214', '112412', '122114',
  '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112',
  '421211', '212141', '214121', '412121', '111143', '111341', '131141', '114113',
  '114311', '411113', '411311', '113141', '114131', '311141', '411131', '211412',
  '211214', '211232', '2331112',
]

function encodeCode128B(raw: string): { bars: Array<{ x: number; w: number }>; totalWidth: number } {
  const clean = raw.replace(/[^\x20-\x7E]/g, '') || '000000000000'
  const codes: number[] = [104] // Start Code B
  let checksum = 104

  for (let i = 0; i < clean.length; i++) {
    const code = clean.charCodeAt(i) - 32
    codes.push(code)
    checksum += code * (i + 1)
  }

  codes.push(checksum % 103)
  codes.push(106) // Stop

  const quietZone = 10
  let cursor = quietZone
  const bars: Array<{ x: number; w: number }> = []

  for (const sym of codes) {
    const pattern = CODE128_PATTERNS[sym] || CODE128_PATTERNS[0]
    for (let j = 0; j < pattern.length; j++) {
      const width = Number(pattern[j])
      if (j % 2 === 0) {
        bars.push({ x: cursor, w: width })
      }
      cursor += width
    }
  }

  return { bars, totalWidth: cursor + quietZone }
}

interface Code128BarcodeProps {
  value: string
  height?: number
  showText?: boolean
  className?: string
}

export function Code128Barcode({
  value,
  height = 38,
  showText = true,
  className = '',
}: Code128BarcodeProps) {
  const displayValue = String(value || '').trim()
  const { bars, totalWidth } = React.useMemo(
    () => encodeCode128B(displayValue),
    [displayValue]
  )

  return (
    <div className={`flex flex-col items-center justify-center w-full ${className}`}>
      <svg
        role="img"
        aria-label={`Barcode ${displayValue}`}
        viewBox={`0 0 ${totalWidth} ${height}`}
        preserveAspectRatio="none"
        className="w-full max-w-[210px] bg-white"
        style={{ height: `${height}px` }}
      >
        <rect x={0} y={0} width={totalWidth} height={height} fill="#FFFFFF" />
        {bars.map((bar, idx) => (
          <rect key={idx} x={bar.x} y={0} width={bar.w} height={height} fill="#000000" />
        ))}
      </svg>
      {showText && (
        <span className="font-mono text-[10px] leading-tight tracking-[0.14em] text-slate-900 mt-1 select-all">
          {displayValue}
        </span>
      )}
    </div>
  )
}
