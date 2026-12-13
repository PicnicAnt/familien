import Link from "next/link";
import { strings } from "@/lib/strings";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-2xl font-semibold">{strings.notFound.title}</h1>
      <Link href="/" className="text-stone-600 underline hover:text-stone-900">
        {strings.notFound.backHome}
      </Link>
    </main>
  );
}
