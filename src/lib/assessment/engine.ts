/**
 * The assessment rules engine. Pure functions with no browser or server
 * imports, so the same code runs in the React flow (instant feedback) and in
 * the server action (the check that counts).
 */
import type { AssessmentData, Question, Rule } from "./schema";

export type AnswerValue = {
  // yes-no and single: one value. multi and consents: the selected values.
  // text: the text typed.
  value: string | string[];
  // The "please give details" text, when the question has a follow-up.
  details?: string;
};

export type Answers = Record<string, AnswerValue>;

export type StopRule = Extract<Rule, { action: "stop" | "redirect" }>;

export type Flag = { questionId: string; question: string; note: string };

export type Outcome =
  | { kind: "stop"; questionId: string; rule: StopRule }
  | { kind: "continue"; flags: Flag[] };

export type AnswerSnapshot = {
  id: string;
  section: string;
  question: string;
  answer: string;
  details?: string;
};

const YES_NO = [
  { value: "yes", label: "Yes", exclusive: false },
  { value: "no", label: "No", exclusive: false },
];

export function optionsFor(question: Question) {
  if (question.type === "yes-no") return YES_NO;
  if (question.type === "single" || question.type === "multi") {
    return question.options;
  }
  return [];
}

function selected(answer: AnswerValue | undefined): string[] {
  if (!answer) return [];
  return Array.isArray(answer.value) ? answer.value : [answer.value];
}

/** True when any selected value is in `when`. */
export function matches(
  answer: AnswerValue | undefined,
  when: string | string[],
): boolean {
  const targets = Array.isArray(when) ? when : [when];
  return selected(answer).some((v) => targets.includes(v));
}

export function isVisible(question: Question, answers: Answers): boolean {
  if (!question.showIf) return true;
  return matches(answers[question.showIf.question], question.showIf.equals);
}

export function visibleQuestions(
  assessment: AssessmentData,
  answers: Answers,
): Question[] {
  return assessment.questions.filter((q) => isVisible(q, answers));
}

export function needsFollowUp(question: Question, answer?: AnswerValue) {
  return Boolean(question.followUp && matches(answer, question.followUp.when));
}

/** Returns an error message for the patient, or null when the answer is fine. */
export function validateAnswer(
  question: Question,
  answer: AnswerValue | undefined,
): string | null {
  const values = selected(answer).filter((v) => v.trim() !== "");

  if (question.type === "consents") {
    const missing = question.consents.filter(
      (c) => c.required && !values.includes(c.id),
    );
    if (missing.length > 0) return "Please tick each required box to continue.";
    const known = new Set(question.consents.map((c) => c.id));
    if (values.some((v) => !known.has(v))) return "Please check your answer.";
    return null;
  }

  if (question.type === "yes-no-group") {
    const allowed = new Set(
      question.items.flatMap((item) => [`${item.id}:yes`, `${item.id}:no`]),
    );
    if (values.some((v) => !allowed.has(v))) return "Please check your answer.";
    const unanswered = question.items.filter(
      (item) => !values.some((v) => v.startsWith(`${item.id}:`)),
    );
    if (unanswered.length > 0) return "Please answer each question.";
    if (values.length !== question.items.length) {
      return "Please choose one answer for each question.";
    }
    return null;
  }

  if (question.type === "text") {
    if (question.required && values.length === 0) {
      return "Please enter an answer.";
    }
    if (values.join("").length > 2000) return "Please keep this under 2,000 characters.";
    return null;
  }

  if (question.required && values.length === 0) {
    return question.type === "multi"
      ? "Please choose at least one option."
      : "Please choose an answer.";
  }

  const allowed = new Set(optionsFor(question).map((o) => o.value));
  if (values.some((v) => !allowed.has(v))) return "Please check your answer.";

  if (question.type !== "multi" && values.length > 1) {
    return "Please choose one answer.";
  }

  if (question.type === "multi" && values.length > 1) {
    const exclusive = question.options.filter((o) => o.exclusive);
    if (exclusive.some((o) => values.includes(o.value))) {
      return `"${exclusive[0]?.label}" can't be combined with other answers.`;
    }
  }

  if (needsFollowUp(question, answer) && question.followUp?.required) {
    const details = answer?.details?.trim() ?? "";
    if (details === "") return "Please give us some details.";
    if (details.length > 2000) return "Please keep this under 2,000 characters.";
  }

  return null;
}

/** The first stop or redirect rule this answer triggers, if any. */
export function stopRuleFor(
  question: Question,
  answer: AnswerValue | undefined,
): StopRule | null {
  for (const rule of question.rules) {
    if (rule.action !== "review" && matches(answer, rule.when)) return rule;
  }
  return null;
}

/**
 * Check a whole set of answers. Used by the server before anything is saved:
 * every visible question must be valid and no stop rule may fire.
 */
export function evaluate(
  assessment: AssessmentData,
  answers: Answers,
):
  | Outcome
  | { kind: "invalid"; questionId: string; message: string } {
  const flags: Flag[] = [];

  for (const question of visibleQuestions(assessment, answers)) {
    const answer = answers[question.id];

    const error = validateAnswer(question, answer);
    if (error) return { kind: "invalid", questionId: question.id, message: error };

    const stop = stopRuleFor(question, answer);
    if (stop) return { kind: "stop", questionId: question.id, rule: stop };

    for (const rule of question.rules) {
      if (rule.action === "review" && matches(answer, rule.when)) {
        flags.push({
          questionId: question.id,
          question: question.label,
          note: rule.note,
        });
      }
    }
  }

  return { kind: "continue", flags };
}

/** Questions and answers in plain words, for Supabase, Semble and the patient. */
export function snapshotAnswers(
  assessment: AssessmentData,
  answers: Answers,
): AnswerSnapshot[] {
  return visibleQuestions(assessment, answers).map((question) => {
    const answer = answers[question.id];
    const values = selected(answer);

    let text: string;
    if (question.type === "text") {
      text = values.join("");
    } else if (question.type === "consents") {
      text = question.consents
        .map((c) => `${values.includes(c.id) ? "[x]" : "[ ]"} ${c.label}`)
        .join("\n");
    } else if (question.type === "yes-no-group") {
      text = question.items
        .map((item) => {
          const value = values.find((v) => v.startsWith(`${item.id}:`));
          const said = value?.endsWith(":yes") ? "Yes" : value ? "No" : "-";
          return `${item.label} ${said}`;
        })
        .join("\n");
    } else {
      const options = optionsFor(question);
      text = values
        .map((v) => options.find((o) => o.value === v)?.label ?? v)
        .join(", ");
    }

    return {
      id: question.id,
      section: question.section,
      question: question.label,
      answer: text,
      details: needsFollowUp(question, answer) ? answer?.details?.trim() : undefined,
    };
  });
}

/** Keep only answers to questions the patient could see, in a clean shape. */
export function cleanAnswers(
  assessment: AssessmentData,
  answers: Answers,
): Answers {
  const clean: Answers = {};
  for (const question of visibleQuestions(assessment, answers)) {
    const answer = answers[question.id];
    if (!answer) continue;
    clean[question.id] = {
      value: answer.value,
      details: needsFollowUp(question, answer) ? answer.details?.trim() : undefined,
    };
  }
  return clean;
}
