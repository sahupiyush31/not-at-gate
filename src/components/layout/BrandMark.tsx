import Image from "next/image";
import Link from "next/link";

interface BrandMarkProps {
  subtitle?: string;
}

export function BrandMark({ subtitle = "Hostels & PGs" }: BrandMarkProps) {
  return (
    <Link
      href="/"
      className="group inline-flex items-center gap-2.5 rounded-md py-1 pr-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
    >
      <Image
        src="/logo.png"
        alt="Not At Gate logo"
        width={40}
        height={32}
        priority
        className="h-8 w-auto shrink-0 object-contain transition-transform duration-200 group-hover:scale-105"
      />
      <div className="leading-tight">
        <span className="block text-sm font-bold tracking-tight text-[#7a3e22]">
          Not At Gate
        </span>
        <span className="block text-[11px] font-medium text-[#834b30]">
          {subtitle}
        </span>
      </div>
    </Link>
  );
}
