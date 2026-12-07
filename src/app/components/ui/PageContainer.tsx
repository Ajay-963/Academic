import type { HTMLAttributes, ReactNode } from "react";

type PageContainerProps = HTMLAttributes<HTMLDivElement> & {
  children: ReactNode;
};

/**
 * Shared responsive container aligning page headers and content edges
 * with the global Navbar across mobile, tablet, and desktop breakpoints.
 */
export default function PageContainer({
  className = "",
  children,
  ...props
}: PageContainerProps) {
  return (
    <div
      className={`mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}
