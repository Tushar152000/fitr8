import { legalInline, type LegalBlock, type LegalDoc } from "@fitr8/contracts";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { LegalPage } from "./legal-page";
import { SharePage } from "./share-page";

/** Markup text (`[label](href)`, `**bold**`) as React: FITR8 pages via Link, the rest as <a>. */
function Inline({ text }: { text: string }) {
  return (
    <>
      {legalInline(text).map((run, i) =>
        run.href?.startsWith("/") ? (
          <Link key={i} href={run.href}>
            {run.text}
          </Link>
        ) : run.href ? (
          <a
            key={i}
            href={run.href}
            {...(run.href.startsWith("http") ? { target: "_blank", rel: "noopener" } : {})}
          >
            {run.text}
          </a>
        ) : run.bold ? (
          <b key={i} className="font-semibold text-fitr8-ink">
            {run.text}
          </b>
        ) : (
          <Fragment key={i}>{run.text}</Fragment>
        ),
      )}
    </>
  );
}

function Block({ block }: { block: LegalBlock }) {
  if (typeof block === "string")
    return (
      <p>
        <Inline text={block} />
      </p>
    );
  if ("h" in block) return <h3>{block.h}</h3>;
  if ("note" in block)
    return (
      <p className="rounded-2xl bg-fitr8-lilac-soft px-5 py-4 !text-fitr8-ink">
        <Inline text={block.note} />
      </p>
    );
  return (
    <ul>
      {block.list.map((item) => (
        <li key={item}>
          <Inline text={item} />
        </li>
      ))}
    </ul>
  );
}

/**
 * A legal document from `@fitr8/contracts` LEGAL_DOCS (the same text the app shows): "In short",
 * a linked contents list, then each section with its anchor. `extras[sectionId]` adds web-only
 * content at the end of a section (e.g. the analytics choice on the Privacy Policy).
 */
export function LegalDocPage({
  doc,
  extras = {},
}: {
  doc: LegalDoc;
  extras?: Record<string, ReactNode>;
}) {
  return (
    <LegalPage
      title={doc.title}
      updated={doc.updated}
      action={<SharePage title={`${doc.title} · FITR8`} text={doc.description} />}
      intro={<p className="!mt-0 !text-lg">{doc.intro}</p>}
    >
      <section aria-labelledby="in-short" className="mt-8 rounded-[20px] bg-fitr8-soft p-6 sm:p-7">
        <h2 id="in-short" className="!mt-0 !text-[20px]">
          In short
        </h2>
        <ul>
          {doc.summary.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </section>

      <nav aria-label="Contents" className="mt-8 border-y border-line py-6">
        <p className="!mt-0 text-[13px] font-semibold tracking-[0.08em] !text-ink-3 uppercase">
          Contents
        </p>
        <ol className="mt-3 grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
          {doc.sections.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`} className="!font-medium">
                {s.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      {doc.sections.map((s) => (
        <section key={s.id} id={s.id} className="scroll-mt-24">
          <h2>{s.title}</h2>
          {s.blocks.map((b, i) => (
            <Block key={i} block={b} />
          ))}
          {extras[s.id]}
        </section>
      ))}
    </LegalPage>
  );
}
