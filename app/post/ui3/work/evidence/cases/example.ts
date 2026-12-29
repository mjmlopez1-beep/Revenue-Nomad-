/** The example on the start screen: a made-up fractional and a made-up client, and it says so. */
import { paperOf, type PaperDoc } from "@/lib/cases/paper";
import { EMPTY } from "./model";

export const EXAMPLE: PaperDoc = paperOf(
  {
    ...EMPTY,
    clientNamed: true,
    clientName: "Dunmere Freight",
    clientLabel: "A freight carrier",
    role: "Fractional VP Sales",
    start: "2025-03",
    end: "2025-09",
    answers: { ...EMPTY.answers, problem: "Founders closed every deal, and there was no written sales process.", did: "Wrote the sales process, hired reps and set a weekly forecast." },
    quote: { text: "Vera gave us a sales process our team actually follows.", by: "", title: "CEO", where: "" },
    page: {
      asked: true,
      color: "teal",
      does: "A family-owned carrier that quotes loads for manufacturers",
      nums: [
        { k: "Win rate", before: "18%", after: "31%", src: { kind: "crm" } },
        { k: "Days to close", before: "74", after: "41", src: { kind: "crm" } },
        { k: "Quotes sent a month", before: "52", after: "88", src: { kind: "crm" } },
      ],
      chart: { kind: "year", label: "New-client revenue", points: [{ l: "2023", v: 1_900_000, t: "$1.9M" }, { l: "2024", v: 2_000_000, t: "$2.0M" }, { l: "2025", v: 2_900_000, t: "$2.9M" }], src: { kind: "books" } },
    },
  } as Parameters<typeof paperOf>[0],
  { me: { name: "Vera Tran", email: "vera@veratran.example" } },
);
