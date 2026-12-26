import Image from "next/image";

/**
 * Official Ulix wordmark. The gradient lives in the mark; the wordmark is #1D1D1D
 * on light surfaces and #DEE4EA on dark surfaces.
 * unoptimized is required: the image optimizer is auth-gated (GHSA-2464-fhr4-w9xw).
 */
export function UlixLogo({ height = 48 }: { height?: number }) {
  const width = Math.round((height * 173) / 74);
  const size = { height, width };
  return (
    <span className="inline-flex">
      <Image
        src="/ulix-logo.svg"
        alt="Ulix"
        width={width}
        height={height}
        unoptimized
        priority
        className="logo-on-light"
        style={size}
      />
      <Image
        src="/ulix-logo-on-dark.svg"
        alt="Ulix"
        width={width}
        height={height}
        unoptimized
        priority
        className="logo-on-dark"
        style={size}
      />
    </span>
  );
}
