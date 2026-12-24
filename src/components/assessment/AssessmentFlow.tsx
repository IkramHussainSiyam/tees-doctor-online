/**
 * The whole assessment journey on one page:
 * intro -> questions -> (stop) -> your details -> order -> identity -> submitted
 *
 * Answers stay in this tab only (sessionStorage) until the patient submits
 * their details. Nothing is saved anywhere if a stop rule ends the journey.
 */
import Eyebrow from "$/components/typography/eyebrow/eyebrow";
import Text from "$/components/typography/text/text";
import Button from "$/components/ui/button/button";
import {
  needsFollowUp,
  optionsFor,
  stopRuleFor,
  validateAnswer,
  visibleQuestions,
  type AnswerValue,
  type Answers,
  type StopRule,
} from "$/lib/assessment/engine";
import type { AssessmentData, Question } from "$/lib/assessment/schema";
import { actions, isInputError } from "astro:actions";
import { CircleCheck, Lock, TriangleAlert } from "lucide-react";
import {
  findOption,
  hasOptions,
  optionName,
  orderLine,
} from "$/lib/assessment/options";
import type { ProductOption } from "$/lib/assessment/options";
import OptionPicker, { optionStorageKey } from "./OptionPicker";
import { useEffect, useMemo, useRef, useState, type SubmitEvent } from "react";
// Field styles (.form-field) come from the shared form component.
import "$/components/ui/form/form.css";
import "./assessment.css";

export type Step =
  | "intro"
  | "question"
  | "stop"
  | "details"
  | "order"
  | "identity"
  | "submitted";

type Profile = {
  firstName: string;
  lastName: string;
  dob: string;
  phone: string;
};

export type AssessmentFlowProps = {
  assessmentId: string;
  treatmentSlug: string;
  assessment: AssessmentData;
  // Question bodies, already turned from Markdown into HTML on the server.
  bodies: Record<string, string>;
  user: {
    email: string;
    profile: Profile | null;
    // A clinician has accepted their photo ID: name and date of birth can't
    // be changed here any more.
    detailsLocked?: boolean;
    // That photo ID is recent enough not to be asked for again.
    idOnFile?: { reference: string; checkedAt: string } | null;
    // Where their last order went, or their saved default.
    savedAddress?: Address | null;
  } | null;
  // Set when the page is opened to carry on a saved consultation.
  resume: {
    consultationId: string;
    reference: string;
    step: Step;
    // Back from the payment page without paying.
    payment?: PaymentNotice;
    // What they chose on their last payment attempt.
    orderDefaults?: OrderDefaults;
  } | null;
  // Medicine option chosen on the treatment page or saved on the consultation.
  selectedOptionId?: string | null;
};

type PaymentNotice = "failed" | "cancelled" | "pending";

type Address = { line1: string; line2: string; city: string; postcode: string };

type OrderDefaults = {
  deliveryMethod: string;
  address: Address;
};

const formatAddress = (a: Address) =>
  [a.line1, a.line2, a.city, a.postcode].filter(Boolean).join(", ");

const sameAddress = (a: Address, b: Address) =>
  formatAddress(a).toLowerCase() === formatAddress(b).toLowerCase();

const DECLARATION =
  "I'm ordering this treatment for myself, and my answers are true and complete.";

const PAYMENT_NOTICES: Record<PaymentNotice, string> = {
  failed:
    "Your payment didn't go through and you have not been charged. Please check your card details and try again, or use another card.",
  cancelled:
    "You cancelled the payment and have not been charged. You can try again when you're ready.",
  pending:
    "We're still waiting for the payment provider to confirm your payment. Please wait a minute and refresh this page before trying again, so you aren't charged twice.",
};

type Saved = { answers: Answers; step: Step; index: number };

const formatPence = (pence: number) => `£${(pence / 100).toFixed(2)}`;

/** What happens to the payment: charged now, refunded if declined. */
const PAYMENT_TERMS =
  "Your card is charged when you place your order. If our clinician decides this treatment isn't suitable for you, you'll get a full refund automatically.";

/** The medicine chosen on the treatment page, shown before the questions. */
function SelectedTreatment({ option }: { option: ProductOption }) {
  return (
    <section
      className="assessment-selected"
      aria-label="Your selected treatment"
    >
      <p className="assessment-selected-eyebrow">Your selected treatment</p>
      <p className="assessment-selected-name">
        <strong>{optionName(option)}</strong>
        <span>{formatPence(option.pricePence)}</span>
      </p>
      <p className="assessment-selected-text">
        You still need to complete this assessment, even if you've used this
        treatment before: the law requires a clinician to review it each time.
        You can change the strength or pack size when you order. {PAYMENT_TERMS}
      </p>
    </section>
  );
}

const TRACKER = [
  { label: "Consultation", steps: ["intro", "question", "stop"] },
  { label: "Your details", steps: ["details"] },
  { label: "Order", steps: ["order"] },
  { label: "Identity check", steps: ["identity"] },
] as const;

export default function AssessmentFlow({
  assessmentId,
  treatmentSlug,
  assessment,
  bodies,
  user,
  resume,
  selectedOptionId = null,
}: AssessmentFlowProps) {
  const storageKey = `assessment:${assessmentId}`;
  const [optionId, setOptionId] = useState<string | null>(selectedOptionId);
  const selectedOption = findOption(assessment.order, optionId);

  // Chosen on the treatment page but the link lost it (e.g. typed URL):
  // use what the browser remembered, if it's still a valid option.
  useEffect(() => {
    if (selectedOptionId) return;
    try {
      const saved = sessionStorage.getItem(optionStorageKey(assessmentId));
      if (findOption(assessment.order, saved)) setOptionId(saved);
    } catch {
      // Storage unavailable: they can choose in the order step.
    }
  }, [assessment.order, assessmentId, selectedOptionId]);

  const [step, setStep] = useState<Step>(resume?.step ?? "intro");
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Answers>({});
  const [stopRule, setStopRule] = useState<StopRule | null>(null);
  const [consultationId, setConsultationId] = useState(resume?.consultationId);
  const [reference, setReference] = useState(resume?.reference);
  // Returning patient whose photo ID a clinician has already accepted: the
  // identity step is skipped (the server decides for sure after payment).
  const idOnFile = Boolean(user?.idOnFile) && step !== "identity";
  const stepTotal = idOnFile ? 3 : 4;
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [restored, setRestored] = useState(Boolean(resume));
  const headingRef = useRef<HTMLHeadingElement>(null);

  const questions = useMemo(
    () => visibleQuestions(assessment, answers),
    [assessment, answers],
  );
  const question: Question | undefined = questions[index];

  // Restore answers after a reload, or after logging in part way through.
  useEffect(() => {
    if (resume) return;
    try {
      const saved = sessionStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved) as Saved;
        setAnswers(parsed.answers);
        setIndex(parsed.index);
        setStep(parsed.step);
      }
    } catch {
      sessionStorage.removeItem(storageKey);
    }
    setRestored(true);
  }, [resume, storageKey]);

  useEffect(() => {
    if (!restored || consultationId) return;
    if (step === "stop") {
      sessionStorage.removeItem(storageKey);
      return;
    }
    const saved: Saved = { answers, step, index };
    sessionStorage.setItem(storageKey, JSON.stringify(saved));
  }, [answers, step, index, restored, consultationId, storageKey]);

  // Move focus to the new heading on each screen, for keyboard and screen
  // reader users, and bring the card into view. Not when the page first
  // loads: the patient starts at the top of the page.
  const firstScreen = useRef(true);
  useEffect(() => {
    if (!restored) return;
    if (firstScreen.current) {
      firstScreen.current = false;
      return;
    }
    headingRef.current?.focus({ preventScroll: true });
    headingRef.current
      ?.closest(".assessment-card")
      ?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [step, index, restored]);

  const go = (next: Step) => {
    setError(null);
    setStep(next);
  };

  const setAnswer = (id: string, value: AnswerValue) => {
    setError(null);
    setAnswers((prev) => ({ ...prev, [id]: value }));
  };

  // ---------------------------------------------------------------------------
  // Questions
  // ---------------------------------------------------------------------------

  const continueQuestion = () => {
    if (!question) return;
    const answer = answers[question.id];

    const message = validateAnswer(question, answer);
    if (message) {
      setError(message);
      return;
    }

    const stop = stopRuleFor(question, answer);
    if (stop) {
      setStopRule(stop);
      go("stop");
      return;
    }

    setError(null);
    if (index + 1 < questions.length) {
      setIndex(index + 1);
    } else {
      go("details");
    }
  };

  const backQuestion = () => {
    setError(null);
    if (index === 0) go("intro");
    else setIndex(index - 1);
  };

  // ---------------------------------------------------------------------------
  // Server steps
  // ---------------------------------------------------------------------------

  const fail = (err: unknown) => {
    if (isInputError(err)) {
      const first = Object.values(err.fields).flat()[0];
      setError(first ?? "Please check your details.");
    } else if (err && typeof err === "object" && "message" in err) {
      setError(String(err.message));
    } else {
      setError("Something went wrong. Please try again.");
    }
  };

  const submitDetails = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const get = (name: string) => String(form.get(name) ?? "").trim();

    const day = get("dob-day").padStart(2, "0");
    const month = get("dob-month").padStart(2, "0");
    const year = get("dob-year");

    setPending(true);
    setError(null);
    const { data, error } = await actions.assessment.submit({
      assessmentId,
      answers,
      optionId: optionId ?? undefined,
      details: {
        firstName: get("firstName"),
        lastName: get("lastName"),
        dob: `${year}-${month}-${day}`,
        phone: get("phone"),
        email: user ? undefined : get("email"),
        password: user ? undefined : String(form.get("password") ?? ""),
        agreeTerms: form.get("agreeTerms") === "on" ? true : (false as true),
      },
      declaration: form.get("declaration") === "on" ? true : (false as true),
    });
    setPending(false);

    if (error) {
      fail(error);
      return;
    }

    sessionStorage.removeItem(storageKey);
    setConsultationId(data.consultationId);
    const url = new URL(window.location.href);
    url.searchParams.set("consultation", data.consultationId);
    window.history.replaceState(null, "", url);
    go("order");
  };

  const submitOrder = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!consultationId) return;
    const form = new FormData(event.currentTarget);
    const get = (name: string) => String(form.get(name) ?? "").trim();

    setPending(true);
    setError(null);
    const { data, error } = await actions.order.checkout({
      consultationId,
      optionId: get("option") || optionId || undefined,
      deliveryMethod: get("delivery"),
      address: {
        line1: get("line1"),
        line2: get("line2") || undefined,
        city: get("city"),
        postcode: get("postcode"),
      },
      saveAddress: form.get("saveAddress") === "on",
    });

    if (error) {
      setPending(false);
      fail(error);
      return;
    }
    if (data.paid) {
      // An earlier attempt had already gone through.
      setPending(false);
      setReference(data.reference);
      go(data.next);
      return;
    }
    // Off to Cashflows' secure page. The button stays disabled meanwhile.
    window.location.assign(data.checkoutUrl);
  };

  const submitIdentity = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!consultationId) return;
    const form = new FormData(event.currentTarget);
    form.set("consultationId", consultationId);

    setPending(true);
    setError(null);
    const { data, error } = await actions.identity.upload(form);
    setPending(false);

    if (error) {
      fail(error);
      return;
    }
    setReference(data.reference);
    go("submitted");
  };

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  const titles: Partial<Record<Step, string>> = {
    details: "Your details",
    order: "Complete your order",
    identity: "Verify your identity",
    submitted: "Thank you, we have your assessment",
  };

  if (!restored) {
    return <div className="assessment-flow" aria-busy="true" />;
  }

  return (
    <div className="assessment-flow">
      <header className="assessment-hero">
        <Eyebrow>ONLINE HEALTH ASSESSMENT</Eyebrow>
        <Text tag="h1" textStyle="h1" maxWidth={20}>
          {titles[step] ?? assessment.title}
        </Text>
        <Text
          tag="p"
          textStyle="sm"
          maxWidth={65}
          className="text-color-accent"
        >
          {step === "submitted"
            ? "A clinician will review it. Here is what happens next."
            : assessment.summary}
        </Text>
        {!assessment.clinicallyApproved && (
          <p className="assessment-draft-banner">
            Test version: these questions and rules are waiting for clinical
            sign-off.
          </p>
        )}
        {step !== "intro" && step !== "stop" && (
          <Tracker step={step} skipIdentity={idOnFile} />
        )}
      </header>

      <div className="assessment-card">
        <div className="assessment-main">
          {step === "intro" && (
            <Intro
              headingRef={headingRef}
              assessment={assessment}
              selected={selectedOption}
              onStart={() => {
                setIndex(0);
                go("question");
              }}
            />
          )}

          {step === "question" && question && (
            <QuestionScreen
              headingRef={headingRef}
              question={question}
              number={index + 1}
              total={questions.length}
              body={bodies[question.id]}
              answer={answers[question.id]}
              error={error}
              onChange={(value) => setAnswer(question.id, value)}
              onContinue={continueQuestion}
              onBack={backQuestion}
            />
          )}

          {step === "stop" && stopRule && (
            <StopScreen headingRef={headingRef} rule={stopRule} />
          )}

          {step === "details" && (
            <DetailsScreen
              stepTotal={stepTotal}
              headingRef={headingRef}
              user={user}
              treatmentSlug={treatmentSlug}
              assessmentId={assessmentId}
              error={error}
              pending={pending}
              onSubmit={submitDetails}
              onBack={() => {
                setIndex(questions.length - 1);
                go("question");
              }}
            />
          )}

          {step === "order" && (
            <OrderScreen
              stepTotal={stepTotal}
              savedAddress={user?.savedAddress ?? null}
              optionId={optionId}
              onOptionChange={setOptionId}
              notice={resume?.payment}
              defaults={resume?.orderDefaults}
              headingRef={headingRef}
              assessment={assessment}
              error={error}
              pending={pending}
              onSubmit={submitOrder}
            />
          )}

          {step === "identity" && (
            <IdentityScreen
              headingRef={headingRef}
              error={error}
              pending={pending}
              onSubmit={submitIdentity}
            />
          )}

          {step === "submitted" && (
            <SubmittedScreen
              headingRef={headingRef}
              reference={reference}
              idReused={idOnFile}
            />
          )}
        </div>

        <aside className="assessment-aside" aria-label="Important information">
          {step === "order" ? (
            <OrderSummary assessment={assessment} optionId={optionId} />
          ) : (
            <InfoCard
              tone="green"
              icon={<Lock aria-hidden="true" />}
              title="Private and confidential"
            >
              Your answers are only used for your care. A UK-registered
              clinician reviews them. It does not guarantee a prescription.
            </InfoCard>
          )}
          <InfoCard
            tone="red"
            icon={<TriangleAlert aria-hidden="true" />}
            title="Not an emergency service"
          >
            If you have a medical emergency, such as chest pain, severe bleeding
            or difficulty breathing, call 999 or go to your nearest A&amp;E. For
            urgent advice call NHS 111.
          </InfoCard>
        </aside>
      </div>
    </div>
  );
}

// =============================================================================
// Pieces
// =============================================================================

type HeadingRef = React.RefObject<HTMLHeadingElement | null>;

function Tracker({
  step,
  skipIdentity,
}: {
  step: Step;
  skipIdentity: boolean;
}) {
  const items = skipIdentity
    ? TRACKER.filter((t) => t.label !== "Identity check")
    : TRACKER;
  const current = items.findIndex((t) =>
    (t.steps as readonly Step[]).includes(step),
  );
  const done = step === "submitted" ? items.length : current;

  return (
    <ol className="assessment-tracker" aria-label="Progress">
      {items.map((item, i) => {
        const state = i < done ? "done" : i === current ? "current" : "todo";
        return (
          <li
            key={item.label}
            data-state={state}
            aria-current={state === "current" ? "step" : undefined}
          >
            <span className="assessment-tracker-number">{i + 1}</span>
            <span>
              {item.label}
              {state === "done" && <span className="sr-only"> (done)</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function InfoCard({
  tone,
  icon,
  title,
  children,
}: {
  tone: "green" | "red";
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="assessment-info" data-tone={tone}>
      <h2 className="assessment-info-title">
        <span className="assessment-info-icon">{icon}</span>
        {title}
      </h2>
      <p>{children}</p>
    </section>
  );
}

function OrderSummary({
  assessment,
  optionId,
}: {
  assessment: AssessmentData;
  optionId: string | null;
}) {
  const { order } = assessment;
  const cheapest = Math.min(...order.deliveryOptions.map((d) => d.pricePence));
  const line = orderLine(order, optionId);
  return (
    <section className="assessment-info" data-tone="green">
      <h2 className="assessment-info-title">
        <span className="assessment-info-icon">
          <Lock aria-hidden="true" />
        </span>
        Order summary
      </h2>
      <dl className="assessment-summary">
        {line && (
          <div>
            <dt>{line.name}</dt>
            <dd>{formatPence(line.pricePence)}</dd>
          </div>
        )}
        <div>
          <dt>Delivery</dt>
          <dd>from {formatPence(cheapest)}</dd>
        </div>
      </dl>
      <p>{PAYMENT_TERMS}</p>
    </section>
  );
}

function Intro({
  headingRef,
  assessment,
  selected,
  onStart,
}: {
  headingRef: HeadingRef;
  assessment: AssessmentData;
  selected?: ProductOption;
  onStart: () => void;
}) {
  return (
    <>
      <h2 ref={headingRef} tabIndex={-1} className="assessment-heading-lg">
        Before you start
      </h2>
      {selected && <SelectedTreatment option={selected} />}
      <ul className="assessment-checklist" role="list">
        {assessment.intro.steps.map((item) => (
          <li key={item}>
            <CircleCheck aria-hidden="true" />
            {item}
          </li>
        ))}
      </ul>
      <div className="assessment-note">
        <h3>Medicines this assessment may cover</h3>
        <p>{assessment.intro.medicines}</p>
      </div>
      <div className="assessment-actions">
        <Button tag="button" type="button" onClick={onStart}>
          Start Assessment
          <Button.Icon />
        </Button>
      </div>
    </>
  );
}

function QuestionScreen({
  headingRef,
  question,
  number,
  total,
  body,
  answer,
  error,
  onChange,
  onContinue,
  onBack,
}: {
  headingRef: HeadingRef;
  question: Question;
  number: number;
  total: number;
  body?: string;
  answer?: AnswerValue;
  error: string | null;
  onChange: (value: AnswerValue) => void;
  onContinue: () => void;
  onBack: () => void;
}) {
  const errorId = `${question.id}-error`;
  const values = answer
    ? Array.isArray(answer.value)
      ? answer.value
      : [answer.value]
    : [];

  const toggle = (value: string, exclusive: boolean) => {
    let next: string[];
    if (values.includes(value)) {
      next = values.filter((v) => v !== value);
    } else if (exclusive) {
      next = [value];
    } else {
      const exclusiveValues =
        question.type === "multi"
          ? question.options.filter((o) => o.exclusive).map((o) => o.value)
          : [];
      next = [...values.filter((v) => !exclusiveValues.includes(v)), value];
    }
    onChange({ ...answer, value: next });
  };

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onContinue();
      }}
    >
      <div className="assessment-progress">
        <p className="assessment-section">{question.section}</p>
        <p className="assessment-count">
          Question {number} of {total}
        </p>
        <progress value={number} max={total} aria-hidden="true" />
      </div>

      <fieldset
        className="assessment-fieldset"
        aria-describedby={error ? errorId : undefined}
      >
        <legend>
          <h2 ref={headingRef} tabIndex={-1} className="assessment-heading">
            {question.label}
          </h2>
        </legend>

        {question.help && <p className="assessment-help">{question.help}</p>}

        {body && (
          <div
            className="assessment-body"
            // Trusted: our own content files, converted on the server.
            dangerouslySetInnerHTML={{ __html: body }}
          />
        )}

        {(question.type === "yes-no" || question.type === "single") && (
          <div className="assessment-options">
            {optionsFor(question).map((option) => (
              <label key={option.value} className="assessment-option">
                <input
                  type="radio"
                  name={question.id}
                  value={option.value}
                  checked={values.includes(option.value)}
                  onChange={() => onChange({ ...answer, value: option.value })}
                />
                {option.label}
              </label>
            ))}
          </div>
        )}

        {question.type === "multi" && (
          <div className="assessment-options">
            {question.options.map((option) => (
              <label key={option.value} className="assessment-option">
                <input
                  type="checkbox"
                  name={question.id}
                  value={option.value}
                  checked={values.includes(option.value)}
                  onChange={() => toggle(option.value, option.exclusive)}
                />
                {option.label}
              </label>
            ))}
          </div>
        )}

        {question.type === "yes-no-group" && (
          <div className="assessment-group">
            {question.items.map((item) => {
              const current = values.find((v) => v.startsWith(`${item.id}:`));
              const choose = (said: "yes" | "no") =>
                onChange({
                  ...answer,
                  value: [
                    ...values.filter((v) => !v.startsWith(`${item.id}:`)),
                    `${item.id}:${said}`,
                  ],
                });
              return (
                <div
                  key={item.id}
                  role="radiogroup"
                  aria-labelledby={`${question.id}-${item.id}`}
                  className="assessment-group-item"
                >
                  <p id={`${question.id}-${item.id}`}>{item.label}</p>
                  <div className="assessment-options" data-layout="inline">
                    {(["yes", "no"] as const).map((said) => (
                      <label key={said} className="assessment-option">
                        <input
                          type="radio"
                          name={`${question.id}-${item.id}`}
                          value={said}
                          checked={current === `${item.id}:${said}`}
                          onChange={() => choose(said)}
                        />
                        {said === "yes" ? "Yes" : "No"}
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {question.type === "consents" && (
          <div className="assessment-consents">
            {question.consents.map((consent) => (
              <label key={consent.id} className="assessment-consent">
                <input
                  type="checkbox"
                  name={question.id}
                  value={consent.id}
                  checked={values.includes(consent.id)}
                  onChange={() => toggle(consent.id, false)}
                />
                <span>
                  {consent.label}
                  {!consent.required && (
                    <span className="assessment-optional"> (optional)</span>
                  )}
                </span>
              </label>
            ))}
          </div>
        )}

        {question.type === "text" && (
          <div className="form-field">
            <label className="sr-only" htmlFor={`${question.id}-text`}>
              {question.label}
            </label>
            <textarea
              id={`${question.id}-text`}
              maxLength={2000}
              value={typeof answer?.value === "string" ? answer.value : ""}
              onChange={(e) => onChange({ value: e.target.value })}
            />
          </div>
        )}

        {needsFollowUp(question, answer) && question.followUp && (
          <div className="form-field assessment-follow-up">
            <label
              className="form-field-label"
              htmlFor={`${question.id}-details`}
            >
              {question.followUp.label}
            </label>
            <textarea
              id={`${question.id}-details`}
              maxLength={2000}
              value={answer?.details ?? ""}
              onChange={(e) =>
                onChange({
                  value: answer?.value ?? "",
                  details: e.target.value,
                })
              }
            />
          </div>
        )}
      </fieldset>

      <ErrorMessage id={errorId} error={error} />

      <div className="assessment-actions">
        <Button
          tag="button"
          type="button"
          variant="secondary"
          className="assessment-back"
          onClick={onBack}
        >
          Back
        </Button>
        <Button tag="button" type="submit" variant="no-icon">
          Continue
        </Button>
      </div>
    </form>
  );
}

function StopScreen({
  headingRef,
  rule,
}: {
  headingRef: HeadingRef;
  rule: StopRule;
}) {
  const isRedirect = rule.action === "redirect";
  return (
    <>
      <span className="assessment-stop-icon">
        <TriangleAlert aria-hidden="true" />
      </span>
      <h2 ref={headingRef} tabIndex={-1} className="assessment-heading-lg">
        {isRedirect
          ? "This treatment isn't right for you"
          : "We can't treat this online"}
      </h2>
      <p className="assessment-text">{rule.message}</p>

      {rule.action === "stop" && rule.crisis && (
        <div className="assessment-crisis" role="note">
          <h3>If you need to talk to someone now</h3>
          <ul role="list">
            <li>
              Samaritans, any time, free: call <a href="tel:116123">116 123</a>
            </li>
            <li>
              NHS 111, then choose the mental health option: call{" "}
              <a href="tel:111">111</a>
            </li>
            <li>
              If your life is at risk, call <a href="tel:999">999</a> or go to
              A&amp;E
            </li>
          </ul>
        </div>
      )}

      <div className="assessment-note">
        <h3>You have not been charged</h3>
        <p>
          We have not saved a prescription request. You can come back and start
          another assessment at any time.
        </p>
      </div>

      <div className="assessment-actions">
        <Button
          variant="secondary"
          className="assessment-back"
          href="/treatments"
        >
          Back to treatments
        </Button>
        {rule.action === "redirect" ? (
          <Button variant="no-icon" href={rule.href}>
            {rule.linkText}
          </Button>
        ) : (
          <Button variant="no-icon" href="https://111.nhs.uk/">
            NHS 111 online
          </Button>
        )}
      </div>
    </>
  );
}

function DetailsScreen({
  stepTotal,
  headingRef,
  user,
  treatmentSlug,
  assessmentId,
  error,
  pending,
  onSubmit,
  onBack,
}: {
  stepTotal: number;
  headingRef: HeadingRef;
  user: AssessmentFlowProps["user"];
  treatmentSlug: string;
  assessmentId: string;
  error: string | null;
  pending: boolean;
  onSubmit: (event: SubmitEvent<HTMLFormElement>) => void;
  onBack: () => void;
}) {
  const profile = user?.profile;
  const [year, month, day] = profile?.dob.split("-") ?? [];
  const [editing, setEditing] = useState(false);
  const loginHref = `/patient-login?next=${encodeURIComponent(
    `/treatments/${treatmentSlug}/assessment/${assessmentId}`,
  )}`;
  // Returning patient: confirm what we have rather than fill it in again.
  const confirming = Boolean(profile) && !editing;

  return (
    <form onSubmit={onSubmit}>
      <p className="assessment-section">Step 2 of {stepTotal}: Your details</p>
      <h2 ref={headingRef} tabIndex={-1} className="assessment-heading">
        {!user
          ? "Create your account"
          : confirming
            ? "Confirm your details"
            : "Check your details"}
      </h2>
      {confirming ? (
        <p className="assessment-text">
          Please check these are still right. They need to match your photo ID.
        </p>
      ) : (
        <p className="assessment-text">
          We need a few details to check your identity. Enter your name as it
          appears on your official ID, such as your passport.
        </p>
      )}
      {user ? (
        !confirming && (
          <p className="assessment-help">Signed in as {user.email}.</p>
        )
      ) : (
        <p className="assessment-help">
          Already have an account? <a href={loginHref}>Log in</a> and your
          answers will be kept.
        </p>
      )}

      <div className="assessment-fields">
        {confirming && profile ? (
          <div className="assessment-confirm">
            <dl>
              <div>
                <dt>Name</dt>
                <dd>
                  {profile.firstName} {profile.lastName}
                </dd>
              </div>
              <div>
                <dt>Date of birth</dt>
                <dd>{`${day}/${month}/${year}`}</dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd>{user?.email}</dd>
              </div>
            </dl>
            {user?.detailsLocked ? (
              <p className="assessment-help">
                These match the photo ID our clinician checked. To change them,
                please <a href="/contact">contact us</a>.
              </p>
            ) : (
              <Button
                tag="button"
                type="button"
                variant="link"
                className="assessment-confirm-edit"
                onClick={() => setEditing(true)}
              >
                Change name or date of birth
              </Button>
            )}
            <input type="hidden" name="firstName" value={profile.firstName} />
            <input type="hidden" name="lastName" value={profile.lastName} />
            <input type="hidden" name="dob-day" value={day} />
            <input type="hidden" name="dob-month" value={month} />
            <input type="hidden" name="dob-year" value={year} />
          </div>
        ) : (
          <>
            <div className="assessment-row">
              <Field
                label="First name"
                name="firstName"
                autoComplete="given-name"
                defaultValue={profile?.firstName}
              />
              <Field
                label="Surname"
                name="lastName"
                autoComplete="family-name"
                defaultValue={profile?.lastName}
              />
            </div>

            <fieldset className="assessment-dob">
              <legend className="form-field-label">Date of birth</legend>
              <div className="assessment-row" data-cols="3">
                <Field
                  label="Day"
                  name="dob-day"
                  placeholder="DD"
                  inputMode="numeric"
                  maxLength={2}
                  pattern="\d{1,2}"
                  autoComplete="bday-day"
                  defaultValue={day}
                />
                <Field
                  label="Month"
                  name="dob-month"
                  placeholder="MM"
                  inputMode="numeric"
                  maxLength={2}
                  pattern="\d{1,2}"
                  autoComplete="bday-month"
                  defaultValue={month}
                />
                <Field
                  label="Year"
                  name="dob-year"
                  placeholder="YYYY"
                  inputMode="numeric"
                  maxLength={4}
                  pattern="\d{4}"
                  autoComplete="bday-year"
                  defaultValue={year}
                />
              </div>
            </fieldset>
          </>
        )}

        <Field
          label="Mobile number"
          name="phone"
          type="tel"
          placeholder="07123 456789"
          autoComplete="tel"
          defaultValue={profile?.phone}
        />

        {!user && (
          <>
            <Field
              label="Email address"
              name="email"
              type="email"
              placeholder="name@example.com"
              autoComplete="email"
            />
            <Field
              label="Create a password"
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={10}
              hint="At least 10 characters. A mix of letters, numbers and symbols is best."
            />
          </>
        )}

        <label className="assessment-consent">
          <input type="checkbox" name="declaration" required />
          <span>{DECLARATION}</span>
        </label>

        <label className="assessment-consent">
          <input type="checkbox" name="agreeTerms" required />
          <span>
            I have read and agree to the{" "}
            <a href="/legal/privacy" target="_blank">
              Privacy Policy
            </a>{" "}
            and Terms and Conditions.
          </span>
        </label>
      </div>

      <ErrorMessage error={error} />

      <div className="assessment-actions">
        <Button
          tag="button"
          type="button"
          variant="secondary"
          className="assessment-back"
          onClick={onBack}
        >
          Back
        </Button>
        <Button tag="button" type="submit" variant="no-icon" disabled={pending}>
          {pending ? "Saving..." : "Continue to payment"}
        </Button>
      </div>
    </form>
  );
}

function OrderScreen({
  stepTotal,
  savedAddress,
  headingRef,
  assessment,
  optionId,
  onOptionChange,
  notice,
  defaults,
  error,
  pending,
  onSubmit,
}: {
  stepTotal: number;
  savedAddress: Address | null;
  headingRef: HeadingRef;
  optionId: string | null;
  onOptionChange: (id: string) => void;
  notice?: PaymentNotice;
  defaults?: OrderDefaults;
  assessment: AssessmentData;
  error: string | null;
  pending: boolean;
  onSubmit: (event: SubmitEvent<HTMLFormElement>) => void;
}) {
  const { order } = assessment;
  const [delivery, setDelivery] = useState(
    order.deliveryOptions.find((d) => d.id === defaults?.deliveryMethod)?.id ??
      order.deliveryOptions[0]!.id,
  );
  const deliveryPrice =
    order.deliveryOptions.find((d) => d.id === delivery)?.pricePence ?? 0;
  const line = orderLine(order, optionId);
  const total = (line?.pricePence ?? 0) + deliveryPrice;

  // No medicine chosen on the treatment page: the dropdowns start on the
  // first option, so make that the order's choice and price too.
  useEffect(() => {
    if (hasOptions(order) && !findOption(order, optionId)) {
      onOptionChange(order.options![0]!.id);
    }
  }, [order, optionId, onOptionChange]);

  return (
    <form onSubmit={onSubmit}>
      <p className="assessment-section">
        Step 3 of {stepTotal}: Complete your order
      </p>
      <h2 ref={headingRef} tabIndex={-1} className="assessment-heading">
        Delivery and payment
      </h2>
      <p className="assessment-text">
        Choose how you want your treatment delivered, then pay securely.
      </p>

      {notice && (
        <p className="assessment-notice" role="status">
          <TriangleAlert aria-hidden="true" />
          <span>{PAYMENT_NOTICES[notice]}</span>
        </p>
      )}

      <div className="assessment-fields">
        {hasOptions(order) && (
          <fieldset className="assessment-fieldset">
            <legend className="assessment-subheading">Your treatment</legend>
            <OptionPicker
              options={order.options!}
              defaultId={optionId}
              name="option"
              onChange={(option) => onOptionChange(option.id)}
            />
          </fieldset>
        )}

        <AddressPicker saved={savedAddress} last={defaults?.address} />

        <fieldset className="assessment-fieldset">
          <legend className="assessment-subheading">Delivery method</legend>
          <div className="assessment-options">
            {order.deliveryOptions.map((option) => (
              <label
                key={option.id}
                className="assessment-option"
                data-layout="price"
              >
                <input
                  type="radio"
                  name="delivery"
                  value={option.id}
                  checked={delivery === option.id}
                  onChange={() => setDelivery(option.id)}
                />
                <span>
                  <strong>{option.label}</strong>
                  <span className="assessment-help">{option.description}</span>
                </span>
                <span>{formatPence(option.pricePence)}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <h3 className="assessment-subheading">Payment</h3>
        <p className="assessment-text assessment-secure">
          <Lock aria-hidden="true" />
          <span>
            You'll pay by card on the secure page of our payment provider,
            Cashflows. Your card details are never shared with us.{" "}
            {PAYMENT_TERMS}
          </span>
        </p>

        <dl className="assessment-summary">
          {line && (
            <div>
              <dt>{line.name}</dt>
              <dd>{formatPence(line.pricePence)}</dd>
            </div>
          )}
          <div>
            <dt>Delivery</dt>
            <dd>{formatPence(deliveryPrice)}</dd>
          </div>
          <div data-total>
            <dt>Total</dt>
            <dd>{formatPence(total)}</dd>
          </div>
        </dl>
      </div>

      <ErrorMessage error={error} />

      <div className="assessment-actions">
        <Button tag="button" type="submit" variant="no-icon" disabled={pending}>
          {pending
            ? "Opening secure payment..."
            : `Pay ${formatPence(total)} securely`}
        </Button>
      </div>
    </form>
  );
}

/**
 * Delivery address. A returning patient's saved address is ready to use,
 * with "Deliver somewhere else" for a one-off address, which only replaces
 * the saved one if they tick "Save as my default address".
 */
function AddressPicker({
  saved,
  last,
}: {
  saved: Address | null;
  // What they entered on an earlier payment attempt of this order.
  last?: Address;
}) {
  const [choice, setChoice] = useState<"saved" | "other">(
    saved && (!last || sameAddress(last, saved)) ? "saved" : "other",
  );
  const other = last && !(saved && sameAddress(last, saved)) ? last : undefined;

  const fields = (
    <>
      <Field
        label="Address line 1"
        name="line1"
        autoComplete="address-line1"
        defaultValue={other?.line1}
      />
      <Field
        label="Address line 2 (optional)"
        name="line2"
        autoComplete="address-line2"
        required={false}
        defaultValue={other?.line2}
      />
      <div className="assessment-row">
        <Field
          label="Town or city"
          name="city"
          autoComplete="address-level2"
          defaultValue={other?.city}
        />
        <Field
          label="Postcode"
          name="postcode"
          placeholder="TS1 1AA"
          autoComplete="postal-code"
          defaultValue={other?.postcode}
        />
      </div>
    </>
  );

  if (!saved) {
    return (
      <>
        <h3 className="assessment-subheading">Delivery address</h3>
        {fields}
      </>
    );
  }

  return (
    <fieldset className="assessment-fieldset">
      <legend className="assessment-subheading">Delivery address</legend>
      <div className="assessment-options">
        <label className="assessment-option" data-layout="stacked">
          <input
            type="radio"
            name="addressChoice"
            value="saved"
            checked={choice === "saved"}
            onChange={() => setChoice("saved")}
          />
          <span>
            <strong>Your saved address</strong>
            <span className="assessment-help">{formatAddress(saved)}</span>
          </span>
        </label>
        <label className="assessment-option" data-layout="stacked">
          <input
            type="radio"
            name="addressChoice"
            value="other"
            checked={choice === "other"}
            onChange={() => setChoice("other")}
          />
          <span>
            <strong>Deliver somewhere else</strong>
            <span className="assessment-help">
              For example, your work or where you're staying.
            </span>
          </span>
        </label>
      </div>

      {choice === "saved" ? (
        <>
          <input type="hidden" name="line1" value={saved.line1} />
          <input type="hidden" name="line2" value={saved.line2} />
          <input type="hidden" name="city" value={saved.city} />
          <input type="hidden" name="postcode" value={saved.postcode} />
        </>
      ) : (
        <div className="assessment-fields">
          {fields}
          <label className="assessment-consent">
            <input type="checkbox" name="saveAddress" />
            <span>Save as my default address</span>
          </label>
        </div>
      )}
    </fieldset>
  );
}

function IdentityScreen({
  headingRef,
  error,
  pending,
  onSubmit,
}: {
  headingRef: HeadingRef;
  error: string | null;
  pending: boolean;
  onSubmit: (event: SubmitEvent<HTMLFormElement>) => void;
}) {
  return (
    <form onSubmit={onSubmit}>
      <p className="assessment-section">Step 4 of 4: Verify your identity</p>
      <h2 ref={headingRef} tabIndex={-1} className="assessment-heading">
        Upload your photo ID
      </h2>
      <p className="assessment-text">
        We check your identity before a clinician reviews your answers. Your
        photos are only used for this check.
      </p>

      <div className="assessment-fields">
        <UploadBox
          name="photoId"
          title="Photo ID"
          description="A passport or UK driving licence. All four corners must be visible."
        />
        <UploadBox
          name="facePhoto"
          title="A photo of your face"
          description="Clear and well lit, with no hat or sunglasses."
          capture="user"
        />
      </div>

      <ErrorMessage error={error} />

      <div className="assessment-actions">
        <Button tag="button" type="submit" variant="no-icon" disabled={pending}>
          {pending ? "Uploading..." : "Submit for clinician review"}
        </Button>
      </div>
    </form>
  );
}

function UploadBox({
  name,
  title,
  description,
  capture,
}: {
  name: string;
  title: string;
  description: string;
  capture?: "user";
}) {
  const [fileName, setFileName] = useState<string | null>(null);
  return (
    <label className="assessment-upload" data-filled={Boolean(fileName)}>
      <strong>{title}</strong>
      <span className="assessment-help">{description}</span>
      <input
        type="file"
        name={name}
        accept="image/jpeg,image/png,image/heic,image/heif,image/webp"
        capture={capture}
        required
        onChange={(e) => setFileName(e.target.files?.[0]?.name ?? null)}
      />
      <span className="assessment-upload-button">
        {fileName ? `Selected: ${fileName}` : "Upload a photo"}
      </span>
    </label>
  );
}

function SubmittedScreen({
  headingRef,
  reference,
  idReused,
}: {
  headingRef: HeadingRef;
  reference?: string;
  // Their photo ID was already checked, so it wasn't asked for this time.
  idReused: boolean;
}) {
  const steps = [
    idReused
      ? [
          "Payment received",
          "Thank you. We have your payment, and we already have your checked photo ID. Your receipt is in your inbox, so please check your spam folder too.",
        ]
      : [
          "Payment and ID received",
          "Thank you. We have your payment and photo ID. Your receipt is in your inbox, so please check your spam folder too.",
        ],
    [
      "Clinician review",
      "A UK-registered clinician reviews your answers. They may contact you for more information.",
    ],
    [
      "Decision",
      "If treatment is suitable, we prepare your order. If not, we explain why and where to go instead, and refund your payment in full automatically.",
    ],
    [
      "Dispensing and delivery",
      "A registered pharmacy dispenses and posts your treatment. Order before 4pm for next-day dispatch, subject to approval.",
    ],
  ];
  return (
    <>
      <div className="assessment-reference">
        <p>Your reference</p>
        <p className="assessment-reference-code">{reference}</p>
        <p>Please keep this reference. Quote it if you contact us.</p>
      </div>
      <h2 ref={headingRef} tabIndex={-1} className="assessment-heading-lg">
        What happens next
      </h2>
      <ol className="assessment-next" role="list">
        {steps.map(([title, text], i) => (
          <li key={title}>
            <span className="assessment-next-number">0{i + 1}</span>
            <div>
              <h3>{title}</h3>
              <p>{text}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className="assessment-actions">
        <Button href="/account">
          Go to your account
          <Button.Icon />
        </Button>
      </div>
    </>
  );
}

// =============================================================================
// Form helpers
// =============================================================================

function Field({
  label,
  name,
  hint,
  required = true,
  ...rest
}: React.InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  name: string;
  hint?: string;
}) {
  const id = `field-${name}`;
  return (
    <div className="form-field">
      <label className="form-field-label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        name={name}
        required={required}
        aria-describedby={hint ? `${id}-hint` : undefined}
        {...rest}
      />
      {hint && (
        <p id={`${id}-hint`} className="form-field-description">
          {hint}
        </p>
      )}
    </div>
  );
}

function ErrorMessage({ id, error }: { id?: string; error: string | null }) {
  return (
    <p id={id} className="assessment-error" role="alert" hidden={!error}>
      {error}
    </p>
  );
}
