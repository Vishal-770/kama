import { useState, type ReactNode } from "react";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CircleHelp,
  FileText,
  Layers,
  Lightbulb,
  MapPin,
  Newspaper,
  Radio,
  ShieldCheck,
  Star,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Button, buttonVariants } from "@/components/ui/button";
import { KamaMark } from "@/components/KamaMark";
import income from "../assets/landing/income.webp";
import trust from "../assets/landing/trust.webp";
import tools from "../assets/landing/tools.webp";
import payment from "../assets/landing/payment.webp";
import rating from "../assets/landing/rating.webp";
import account from "../assets/landing/account.webp";
import activity from "../assets/landing/activity.webp";
import request from "../assets/landing/request.webp";
import payments from "../assets/landing/payments.webp";
import review from "../assets/landing/review.webp";
import growth from "../assets/landing/growth.webp";
import vendor from "../assets/landing-vendor.webp";
import "@fontsource-variable/geist";
import "./landing.css";

const releasePage = "https://github.com/navdeep-r/kama/releases/latest";
const androidDownload = releasePage + "/download/app-universal-release.apk";
const navigation = [
  ["About", "#features"],
  ["How it works", "#how-it-works"],
  ["Loan review", "#reviewers"],
  ["Resources", "#faq"],
  ["Updates", "#updates"],
];
const stats = [
  [Layers, "3", "Review layers"],
  [Users, "2", "User roles"],
  [Activity, "12", "Algorithms"],
  [ShieldCheck, "5", "Fraud checks"],
] as const;
const features = [
  [
    income,
    "Living Income Passport",
    "See how much you earn across different sources. Your income record brings payments together, even when your earnings change from month to month.",
  ],
  [
    trust,
    "Transparent Loan Reviews",
    "Follow a loan request from the Android app to the reviewer dashboard. Reviewers can trace each result back to the transactions and calculations behind it.",
  ],
  [
    tools,
    "Ask Kama",
    "Ask about spending and income by voice or text. Use the charts in the reply to see where your money went.",
  ],
  [
    payment,
    "Banking and Payments",
    "Try payments with simulated money, check your balance and look up past transfers in the Android app.",
  ],
  [
    rating,
    "Income Graph",
    "Explore the connections between transactions and see which payments contribute to your income history.",
  ],
];
const steps = [
  ["One", "Create an account", account, "Android app"],
  ["Two", "Check your income", activity, "Income Graph"],
  ["Three", "Request a loan", request, "Amount and term"],
  ["Four", "Review the request", null, "Admin dashboard"],
];
const layers = [
  {
    title: "Fraud Detection",
    body: "Check for circular transfers, unusual cash deposits and patterns in the payment network.",
    facts: ["FlowScope", "25%", "Cycles", "28%", "Network", "15%", "Cash deposits", "18%"],
    range: "Algorithms 1–5",
    total: 5,
    detail: "Digital footprint 14%",
  },
  {
    title: "Income Estimation",
    body: "Combine verified inflows and cash records to estimate earnings across strong and lean months.",
    facts: [
      "Inflow check",
      "Algo 6",
      "Estimation",
      "Algo 7",
      "Stability",
      "Algo 8",
      "Income floor",
      "Algo 9",
    ],
    range: "Algorithms 6–10",
    total: 5,
    detail: "Spending regularity 10",
  },
  {
    title: "Underwriting",
    body: "Compare repayment capacity with the requested terms and inspect the final scorecard.",
    facts: ["Base score", "52 pts", "Stability", "18 pts", "Liquidity", "12 pts", "Consumption", "10 pts"],
    range: "Algorithms 11–12",
    total: 2,
    detail: "Network up to 8 pts",
  },
];
const examples = [
  [
    "Shop owner",
    "Income history",
    "My customers pay in cash and by transfer. I can follow those payments in my income record and see how this month compares with the last one.",
  ],
  [
    "Loan applicant",
    "Loan request",
    "I can check my recent earnings before I choose how much to request and how long I need to repay it.",
  ],
  [
    "Loan reviewer",
    "Underwriting",
    "When an income estimate looks unusual, I can open the calculation and see which payments contributed to it.",
  ],
];
const resources = [
  [BookOpen, "Getting Started", "Install the Android APK and create a sandbox account to explore Kama."],
  [FileText, "Sandbox Guide", "Kama uses simulated money for payments and loan requests."],
  [Wallet, "Income History", "Open Income Graph under Banking Services to trace connected payments."],
  [CircleHelp, "Where Do Loans Go?", "Authorized reviewers see submitted requests in the admin dashboard."],
] as const;
const articles = [
  [
    payments,
    "Find a Payment in Your Account History",
    "Check a transfer against your account activity before you include it in your income record.",
    "Open the account in the Android app and find the payment in its transaction history. Compare the date, amount and sender with the entry in Income Graph.",
  ],
  [
    review,
    "From a Loan Request to a Decision",
    "See what happens after you choose a loan product, enter an amount and submit your preferred term.",
    "A reviewer opens the pending request, checks the applicant’s income and fraud signals, then compares the proposed instalment with repayment capacity before recording a decision.",
  ],
  [
    growth,
    "How Kama Accounts for Lean Months",
    "An unusually busy month can make regular earnings look higher than they are. See how Kama handles income that changes over time.",
    "Kama groups inflows by month and estimates a lower income level for quieter periods. When there are only a few months of history, the estimate also draws on earnings from comparable applicants.",
  ],
];

function Label({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <span className="k-label">
      <Icon aria-hidden />
      {children}
    </span>
  );
}
function Pill({ href, children, tone = "black" }: { href: string; children: ReactNode; tone?: string }) {
  const className = buttonVariants({ variant: "ghost", className: "k-pill " + tone });
  const content = (
    <>
      {children}
      {tone !== "outline" && (
        <span>
          <ArrowUpRight aria-hidden />
        </span>
      )}
    </>
  );
  return href.startsWith("/") ? (
    <Link className={className} to={href}>
      {content}
    </Link>
  ) : (
    <a href={href} className={className}>
      {content}
    </a>
  );
}
function Actions({ light = false }: { light?: boolean }) {
  return (
    <div className="k-actions">
      <Pill href={androidDownload} tone={light ? "white" : "black"}>
        Download for Android
      </Pill>
      <Pill href="/admin" tone="outline">
        Admin Dashboard
      </Pill>
    </div>
  );
}
function Stories() {
  const [index, setIndex] = useState(0);
  const [role, topic, quote] = examples[index];
  return (
    <section className="k-stories k-wrap" aria-label="Example user stories">
      <div>
        <Label icon={ShieldCheck}>Example story</Label>
        <blockquote aria-live="polite">{quote}</blockquote>
      </div>
      <div>
        <div className="k-person">
          <img src={vendor} alt="" loading="lazy" />
          <div>
            {role}
            <small>{topic}</small>
          </div>
        </div>
        <div className="k-stars" aria-label="Illustrative rating, five out of five">
          {Array.from({ length: 5 }, (_, i) => (
            <Star key={i} fill="currentColor" aria-hidden />
          ))}
          <small>5/5 example</small>
        </div>
        <div className="k-controls">
          <Button
            aria-label="Previous story"
            onClick={() => setIndex((index + examples.length - 1) % examples.length)}
          >
            <ArrowLeft />
          </Button>
          0{index + 1}/0{examples.length}
          <Button aria-label="Next story" onClick={() => setIndex((index + 1) % examples.length)}>
            <ArrowRight />
          </Button>
        </div>
      </div>
    </section>
  );
}
function Resources() {
  const [active, setActive] = useState(1);
  return (
    <section className="k-wrap k-center" id="faq">
      <Label icon={BookOpen}>Knowledge center</Label>
      <h2>
        Learn How to Use Kama for
        <br /> Banking and Loan Requests.
      </h2>
      <div className="k-resources">
        {resources.map(([Icon, title, body], i) => (
          <Button
            key={title}
            variant="ghost"
            aria-expanded={active === i}
            onClick={() => setActive(active === i ? -1 : i)}
          >
            <span>
              <Icon />
            </span>
            {title}
            {active === i && <small>{body}</small>}
          </Button>
        ))}
      </div>
    </section>
  );
}
function Updates() {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <section className="k-wrap k-wash" id="updates">
      <Label icon={Newspaper}>Kama updates</Label>
      <div className="k-heading">
        <h2>
          Explore the App and the
          <br /> Loan Review Dashboard.
        </h2>
        <Pill href={releasePage}>View Release</Pill>
      </div>
      {articles.map(([image, title, summary, detail], i) => (
        <article className="k-article" key={title}>
          <span>0{i + 1}</span>
          <div>
            <h3>{title}</h3>
            <p>{summary}</p>
            {open === i && <p>{detail}</p>}
            <Button variant="ghost" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
              {open === i ? "Show Less" : "Learn More"} <ArrowUpRight />
            </Button>
          </div>
          <img alt="" loading="lazy" src={image} />
        </article>
      ))}
    </section>
  );
}
export function LandingPage() {
  return (
    <div className="landing-page" id="top">
      <main>
        <section className="k-hero k-dark">
          <header>
            <a href="#top" aria-label="Kama home">
              <KamaMark inverse />
            </a>
            <nav aria-label="Main navigation">
              {navigation.map(([name, url]) => (
                <a key={url} href={url}>
                  {name}
                </a>
              ))}
            </nav>
            <Pill href="/admin" tone="lime">
              Admin Login
            </Pill>
          </header>
          <div className="k-center">
            <Label icon={Lightbulb}>Mobile banking, real income insights</Label>
            <h1>
              Build an Income Record
              <br /> From the Way You Work
            </h1>
            <p>
              Track payments, understand your earnings and request a loan in Kama’s Android app. Reviewers can
              follow the evidence behind each request in the admin dashboard.
            </p>
            <Actions />
          </div>
          <div className="k-numbers">
            <h3>Kama in Numbers</h3>
            <div>
              {stats.map(([Icon, value, label]) => (
                <div key={label}>
                  <span>
                    <Icon />
                  </span>
                  <div>
                    {value}
                    <small>{label}</small>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
        <section className="k-wrap k-features" id="features">
          <Label icon={ShieldCheck}>Why choose Kama</Label>
          <h2>
            For People Whose Income Changes
            <br /> From Month to Month.
          </h2>
          <div>
            {features.map(([image, title, body]) => (
              <article key={title}>
                <img src={image} alt="" loading="lazy" />
                <h3>{title}</h3>
                <p>{body}</p>
              </article>
            ))}
          </div>
        </section>
        <section id="how-it-works" className="k-wrap k-center k-wash">
          <Label icon={Radio}>How it works</Label>
          <h2>
            From App Setup to Loan Review
            <br /> in Four Steps.
          </h2>
          <ol className="k-steps">
            {steps.map(([number, title, image, caption], i) => (
              <li key={number}>
                <small>Step {number}</small>
                <h3>{title}</h3>
                {image ? (
                  <img src={image} alt="" loading="lazy" />
                ) : (
                  <div>
                    <span>Evidence</span>
                    <span>Review the terms</span>
                    <span>Decision</span>
                  </div>
                )}
                <span>{caption}</span>
                {i < 3 && <ArrowRight aria-hidden />}
              </li>
            ))}
          </ol>
        </section>
        <section id="reviewers" className="k-wrap k-center k-dark">
          <Label icon={Wallet}>Reviewer dashboard</Label>
          <h2>
            See How Kama Reviews
            <br /> Each Loan Application.
          </h2>
          <div className="k-layers">
            {layers.map(({ title, body, facts, range, total, detail }, i) => (
              <article key={title}>
                {i === 1 && <small>Income</small>}
                <h3>{title}</h3>
                <span>
                  <MapPin />
                  Layer 0{i + 1}, {total} algorithms
                </span>
                <p>{body}</p>
                <dl>
                  {facts.map(
                    (fact, j) =>
                      j % 2 === 0 && (
                        <div key={fact}>
                          <dt>{fact}</dt>
                          <dd>{facts[j + 1]}</dd>
                        </div>
                      ),
                  )}
                </dl>
                <div>
                  <span>{range}</span>
                  <progress max={12} value={total} aria-label={title + " share of algorithms"} />
                  <small>
                    {detail}
                    <span>{total} of 12</span>
                  </small>
                </div>
                <Link to="/admin/methodology">View Methodology</Link>
              </article>
            ))}
          </div>
        </section>
        <Stories />
        <Resources />
        <Updates />
        <section id="download" className="k-dark k-center">
          <Label icon={Wallet}>Kama for Android</Label>
          <h2>
            Ready to Explore Your
            <br /> Income With Kama?
          </h2>
          <Actions light />
        </section>
      </main>
      <footer className="k-dark">
        <div>
          <div>
            <a href="#top" aria-label="Kama home">
              <KamaMark inverse />
            </a>
            <p>
              Mobile banking and loan review
              <br /> in a simulated environment.
              <br /> All payments use sandbox funds.
            </p>
          </div>
          <nav>
            <strong>About</strong>
            {navigation.slice(0, 3).map(([name, url]) => (
              <a key={url} href={url}>
                {name}
              </a>
            ))}
          </nav>
          <nav>
            <strong>Mobile App</strong>
            <a href={androidDownload}>Android APK</a>
            <a href={releasePage}>Release notes</a>
            <a href="#faq">Setup guide</a>
          </nav>
          <nav>
            <strong>Reviewers</strong>
            <Link to="/admin">Dashboard</Link>
            <Link to="/admin/methodology">Methodology</Link>
            <Link to="/login">Sign in</Link>
          </nav>
          <nav>
            <strong>Learn</strong>
            <a href="#faq">Resources</a>
            <a href="#updates">Updates</a>
          </nav>
        </div>
        <div>
          <a href="#top">Back to top ↑</a>
          <KamaMark inverse />
          <span>© {new Date().getFullYear()} Kama</span>
        </div>
      </footer>
    </div>
  );
}
