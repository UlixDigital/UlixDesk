import Image from "next/image";

/**
 * Official Ulix wordmark. Light surfaces use the brand blue mark; dark surfaces
 * use the whitish on-dark SVG so the logo stays crisp on the dark sidebar.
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
