import { generateText, Output } from "ai";
import { google } from "@ai-sdk/google";
import { readFile, writeFile } from "node:fs/promises";
import { z } from "zod";
import { extname } from "node:path";

const MIME_TYPES: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

const Paper = z.object({
  subject: z.object({
    code: z.string().min(1).nullable(),
    name: z.string().min(1).nullable(),
    semester: z.number().int().min(1).max(8).nullable(),
  }),
  paper: z.object({
    year: z.number().int().min(1970).max(2100).nullable(),
    maxMarks: z.number().int().min(1).max(100).nullable(),
  }),
  branches: z
    .array(z.object({ branch: z.string().min(1) }))
    .min(1)
    .nullable(),
  questions: z
    .array(
      z.object({
        questionNumber: z
          .string()
          .min(1)
          .nullable()
          .describe('Numerals only, e.g. "2", "5"'),
        letter: z
          .string()
          .min(1)
          .nullable()
          .describe('Alphabets only, e.g. "a", "b"'),
        marks: z.string().min(1).nullable(),
        label: z
          .string()
          .min(1)
          .nullable()
          .describe('Roman numerals only, e.g. "iii", "iv"'),
        text: z.string().min(1).nullable(),
      }),
    )
    .min(1),
});

function getMediaType(filePath: string): string {
  const ext = extname(filePath).toLowerCase();
  const mediaType = MIME_TYPES[ext];
  if (!mediaType)
    throw new Error(`Invalid File Format: ${ext || "no extension"}`);
  return mediaType;
}

async function main() {
  const paths = process.argv.slice(2);
  const pages = await Promise.all(
    paths.map(async (p) => {
      const data = await readFile(p);
      return { type: "file" as const, data, mediaType: getMediaType(p) };
    }),
  );

  const { output } = await generateText({
    model: google("gemini-3.5-flash-lite"),
    output: Output.object({ schema: Paper }),
    messages: [
      {
        role: "user",
        content: [
          {
            type: "text",
            text: "Copy the text exactly as it is printed, \
            and return null if you can't read something.\
            A label is only a roman numeral, never a letter.\
            If a question number or letter is missing,\
            check the previous page and connect it to\
            the last question number and letter.",
          },
          ...pages,
        ],
      },
    ],
  });

  const examType = output.paper.maxMarks
    ? output.paper.maxMarks > 50
      ? "end-term"
      : "mid-term"
    : "unknown";

  const qMap = new Map<string, { text: string; marks: string | null }>();
  for (const q of output.questions) {
    const qNum = (q.questionNumber ?? "") + (q.letter ?? "");
    const qText = (q.label ? `${q.label}. ` : "") + (q.text ?? "") + "\n";
    const existing = qMap.get(qNum);
    qMap.set(
      qNum,
      existing?.text
        ? { ...existing, text: `${existing.text}\n${qText}` }
        : { text: qText, marks: q.marks },
    );
  }
  const questions = Array.from(qMap, ([number, value]) => {
    return {
      number: number,
      marks: value.marks,
      text: value.text,
    };
  });

  const result = {
    ...output,
    paper: { ...output.paper, examType: examType },
    questions: questions,
  };

  //   console.log(output);
  await writeFile(
    "scripts/paper-output.json",
    JSON.stringify(result, null, 2) + "\n",
    "utf8",
  );
}

main().catch((e) => console.error(e));
