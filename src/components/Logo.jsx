// Samwoo Colorant company logo (transparent PNG served from /public).
export default function Logo({ size = 36, className = "" }) {
  return (
    <img
      src={`${import.meta.env.BASE_URL}logo-256.png`}
      width={size}
      height={size}
      alt="Samwoo Colorant"
      className={`logo ${className}`}
      draggable="false"
    />
  );
}
