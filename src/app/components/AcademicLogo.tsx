import Link from "next/link";

type AcademicLogoProps = {
  showName?: boolean;
  size?: "sm" | "md" | "lg";
  href?: string;
};

const sizes = {
  sm: {
    icon: "h-8 w-8 rounded-lg",
    text: "text-base",
  },
  md: {
    icon: "h-8 w-8 rounded-lg sm:h-9 sm:w-9 sm:rounded-xl",
    text: "text-base sm:text-lg",
  },
  lg: {
    icon: "h-11 w-11 rounded-xl",
    text: "text-2xl",
  },
};

export default function AcademicLogo({
  showName = true,
  size = "md",
  href,
}: AcademicLogoProps) {
  const content = (
    <span className="inline-flex shrink-0 items-center gap-2 sm:gap-2.5">
      <span
        className={`${sizes[size].icon} flex shrink-0 items-center justify-center bg-brand text-brand-foreground shadow-xs`}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          className="h-[56%] w-[56%]"
        >
          <path
            d="M4 7.5 12 4l8 3.5L12 11 4 7.5Z"
            fill="currentColor"
          />
          <path
            d="M7 9.2V14c0 1.8 2.2 3.5 5 3.5s5-1.7 5-3.5V9.2"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M20 8v5"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </svg>
      </span>

      {showName && (
        <span
          className={`${sizes[size].text} font-semibold tracking-tight text-foreground`}
        >
          Academic
        </span>
      )}
    </span>
  );

  if (href) {
    return (
      <Link
        href={href}
        aria-label="Academic home"
        className="inline-flex rounded-xl transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {content}
      </Link>
    );
  }

  return content;
}
