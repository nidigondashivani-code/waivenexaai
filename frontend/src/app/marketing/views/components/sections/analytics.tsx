import { motion, useReducedMotion } from "framer-motion";
import {
  AudioLines, ChartColumn, Check, ClipboardCheck, Database, FileSpreadsheet,
  FileText, Headset, PhoneIncoming, PhoneOutgoing, Workflow,
} from "lucide-react";
import { Section, SectionHeading } from "@/app/marketing/views/components/section";

// The miniature illustrations inherit the card's viewport and hover states.
function pulse(delay: number, peak = 1.12) {
  const play = { scale: [1, peak, 1], transition: { delay, duration: 0.48 } };
  return { visible: play, hover: { ...play, transition: { delay: delay / 2, duration: 0.42 } } };
}

function Conversation() {
  return (
    <div className="grid w-full max-w-80 gap-2 text-xs font-medium">
      <motion.span variants={pulse(0.16, 1.04)} className="justify-self-start rounded-xl rounded-bl-sm border border-blue-100 bg-white px-3 py-2 shadow-sm">
        Can I change my booking?
      </motion.span>
      <div className="flex h-9 items-center justify-center gap-1">
        {[5, 9, 16, 8, 21, 30, 17, 8, 13, 22, 12, 6, 14, 27, 34, 24, 10, 16, 8, 5, 12, 21, 28, 14, 9, 16, 7, 4].map((height, i) => (
          <motion.span
            key={i}
            className="w-1 rounded-full bg-gradient-to-b from-cyan-400 to-blue-700"
            style={{ height }}
            variants={pulse(0.18 + i * 0.025, 1.46)}
          />
        ))}
      </div>
      <motion.span variants={pulse(0.82, 1.04)} className="justify-self-end rounded-xl rounded-br-sm bg-primary px-3 py-2 text-white shadow-sm">
        What day works for you?
      </motion.span>
    </div>
  );
}

function Review() {
  return (
    <div className="w-full max-w-72 rounded-xl border border-blue-100 bg-white px-4 py-1 shadow-sm">
      {["Check call outcomes", "Compare handling times", "Review customer sentiment"].map((item, i) => (
        <div key={item} className="flex items-center gap-2.5 border-b border-blue-50 py-2.5 text-xs font-semibold last:border-0">
          <motion.span variants={pulse(0.24 + i * 0.2, 1.3)} className="grid size-5 shrink-0 place-items-center rounded-full bg-cyan-100 text-blue-800">
            <Check className="size-3.5" strokeWidth={3} />
          </motion.span>
          {item}
        </div>
      ))}
    </div>
  );
}

const journey = [
  { icon: PhoneIncoming, label: "Call" },
  { icon: Headset, label: "Agent" },
  { icon: PhoneOutgoing, label: "Transfer" },
];
const data = [
  { icon: Database, label: "Call data" },
  { icon: FileSpreadsheet, label: "CSV" },
  { icon: ChartColumn, label: "BI report" },
];

function Journey() {
  return (
    <div className="grid w-full max-w-72 justify-items-center">
      {journey.map(({ icon: Icon, label }, i) => (
        <div key={label} className="grid w-full justify-items-center">
          {i > 0 && (
            <div className="h-4 w-px bg-sky-300">
              <motion.span
                className="block size-1.5 -translate-x-1/2 rounded-full bg-blue-600"
                variants={{
                  visible: { y: [0, 10, 5], transition: { delay: i * 0.35, duration: 0.56 } },
                  hover: { y: [5, 0, 10, 5], transition: { delay: i * 0.16, duration: 0.55 } },
                }}
              />
            </div>
          )}
          <motion.div
            variants={pulse(0.16 + i * 0.35, 1.04)}
            className={`flex h-8 items-center justify-center gap-2 rounded-lg text-xs font-semibold shadow-sm ${[
              "w-full border border-sky-200 bg-white",
              "w-4/5 bg-sky-200",
              "w-3/5 bg-primary text-white",
            ][i]}`}
          >
            <Icon className="size-4" />
            {label}
          </motion.div>
        </div>
      ))}
    </div>
  );
}

function ExportFlow() {
  return (
    <div className="flex w-full max-w-96">
      {data.map(({ icon: Icon, label }, i) => {
        const travel = { x: ["0%", "100%"], opacity: [0, 1, 1, 0], transition: { delay: i * 0.4, duration: 0.65 } };
        return (
          <div key={label} className="relative grid flex-1 justify-items-center gap-3 text-xs font-semibold">
            {i < data.length - 1 && (
              <div className="absolute top-5 left-1/2 flex h-4 w-full items-center overflow-hidden before:w-full before:border-t before:border-dashed before:border-sky-300">
                <motion.div variants={{ hidden: { opacity: 0 }, visible: travel, hover: travel }} className="absolute w-full opacity-0">
                  <span className="block size-2 rounded-full bg-cyan-500 shadow-[0_0_8px_#22d3ee]" />
                </motion.div>
              </div>
            )}
            <motion.span
              variants={pulse(0.16 + i * 0.38)}
              className={`relative grid size-14 place-items-center rounded-2xl border shadow-md shadow-blue-900/10 ${i === 1
                ? "border-blue-600 bg-gradient-to-br from-sky-500 to-primary text-white ring-4 ring-sky-100"
                : "border-blue-100 bg-white text-primary"}`}
            >
              <Icon className="size-6" strokeWidth={1.75} />
            </motion.span>
            {label}
          </div>
        );
      })}
    </div>
  );
}

const features = [
  {
    title: "AI Conversation Intelligence",
    description: "Read call transcripts alongside sentiment changes to see what customers asked for and where the conversation shifted.",
    icon: AudioLines,
    visual: <Conversation />,
  },
  {
    title: "Agent Performance & Quality",
    description: "Compare success rates and call duration across agents, then review individual interactions for coaching opportunities.",
    icon: ClipboardCheck,
    visual: <Review />,
  },
  {
    title: "Call Journey & Outcomes",
    description: "Follow a call from the first exchange to a handoff. See which calls completed, transferred or ended early.",
    icon: Workflow,
    visual: <Journey />,
  },
  {
    title: "Data Exports & BI",
    description: "Choose a date range and download voice analytics as a CSV file for your spreadsheet or business intelligence reports.",
    icon: FileText,
    visual: <ExportFlow />,
  },
];

export function Analytics() {
  const reduce = useReducedMotion();
  return (
    <Section id="analytics" className="overflow-x-clip bg-gradient-to-b from-white via-primary-soft/25 to-white">
      <SectionHeading
        id="analytics"
        kicker="Analytics dashboard"
        title="Know exactly what your"
        highlight="customers need."
        lead="Every call and chat becomes structured insight. Track resolution, revenue and quality in real time, and spot the next thing to automate."
      />
      <div className="mx-auto mt-10 grid max-w-5xl auto-rows-fr gap-6 md:grid-cols-2">
        {features.map(({ title, description, icon: Icon, visual }, index) => (
          <motion.article
            key={title}
            initial={reduce ? false : "hidden"}
            whileInView={reduce ? undefined : "visible"}
            viewport={{ once: true, amount: 0.16 }}
            variants={{
              hidden: { opacity: 0, x: index % 2 ? 36 : -36 },
              visible: { opacity: 1, x: 0, transition: { duration: 0.6, delay: index * 0.12, ease: [0.22, 1, 0.36, 1] } },
            }}
            whileHover={reduce ? undefined : "hover"}
            className="min-w-0"
          >
            <div className="flex h-full flex-col rounded-2xl border border-primary/10 bg-white p-5 shadow-[0_6px_24px_rgb(11_42_111/0.06)] hover:border-sky-300 hover:shadow-[0_14px_36px_rgb(25_110_205/0.14)] motion-safe:transition-[translate,box-shadow,border-color] motion-safe:duration-300 motion-safe:hover:-translate-y-1 lg:p-7">
              <div
                aria-hidden="true"
                className="mb-6 grid h-44 place-items-center rounded-xl bg-gradient-to-br from-primary-soft/70 via-sky-50 to-cyan-50 px-3 text-primary"
              >
                {visual}
              </div>
              <h3 className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-primary lg:text-xl">
                <Icon aria-hidden className="size-5 shrink-0 text-sky-600" />
                {title}
              </h3>
              <p className="mt-2 text-sm leading-6 text-ink-600">{description}</p>
            </div>
          </motion.article>
        ))}
      </div>
    </Section>
  );
}
