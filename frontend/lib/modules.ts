export type ModuleCard = {
  href: string;
  number: string;
  title: string;
  question: string;
  datasets: string;
  techniques: string[];
};

export const MODULES: ModuleCard[] = [
  {
    href: "/behaviour",
    number: "01",
    title: "Customer behaviour & funnel",
    question: "Where do visitors drop out, and how do sessions behave?",
    datasets: "Retailrocket events · Online Shoppers Intention",
    techniques: ["Funnel rates", "Sessionisation", "Spearman r", "Chi-square"],
  },
  {
    href: "/recommendations",
    number: "02",
    title: "Product recommendations",
    question: "Which products are bought together, and how strongly?",
    datasets: "Instacart Market Basket",
    techniques: ["Co-occurrence", "Support", "Confidence", "Lift"],
  },
  {
    href: "/abandonment",
    number: "03",
    title: "Cart abandonment",
    question: "How many carts never convert, and how fast do buyers return?",
    datasets: "Retailrocket events",
    techniques: ["Cart→purchase matching", "Abandonment rate", "Recovery delay"],
  },
  {
    href: "/retention",
    number: "04",
    title: "Retention & churn",
    question: "Who comes back, who is lapsing, and which customers matter most?",
    datasets: "Online Retail II",
    techniques: ["Repeat retention", "Cohorts", "RFM segments", "Wilson CI"],
  },
  {
    href: "/prediction",
    number: "05",
    title: "Purchase intention",
    question: "Which session signals predict a purchase, and how well?",
    datasets: "Online Shoppers Intention",
    techniques: ["Logistic regression", "ROC AUC", "Calibration", "Lift"],
  },
];
