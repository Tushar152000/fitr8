/** The FAQ-file stub for each question, ready to paste into packages/db/prisma/data/support/*.md. */
export function faqStubs(questions: { question: string }[]): string {
  return questions.map((q) => `## ${q.question}\nWrite the answer here.\n`).join("\n");
}
