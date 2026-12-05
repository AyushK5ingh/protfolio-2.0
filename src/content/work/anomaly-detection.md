---
title: Finding bad data without labels
kicker: Case study · Nestlé India internship
summary: A hybrid rule-based and Isolation Forest system that flags erroneous cells in enterprise datasets, with no manually labeled training data.
year: '2025'
role: 'Full Stack ML Intern, Data Quality & Governance'
order: 3
stack: [Python, pandas, NumPy, scikit-learn, openpyxl, SQL]
metrics:
  - { value: '93.8%', label: 'F1 score' }
  - { value: '99.6%', label: 'recall' }
  - { value: '344k+', label: 'records' }
  - { value: '0.50%', label: 'column-type misclassification' }
---

<!-- Internal work: described at the level of the public resume only. No company data or screenshots. -->

## The problem

A data governance team needs to know which values in a large dataset are wrong: typos, impossible dates, numbers in text columns, outliers that can't be real. The usual ML answer is to train a classifier on labeled examples. Nobody had labels, and asking people to hand-label hundreds of thousands of records wasn't an option.

## Approach: rules for the known, a model for the unknown

Some errors are easy to describe ("a date column can't contain *banana*"), others aren't. So the system has two layers.

<ol class="flow">
  <li><span><strong>Infer column types</strong>Each column is classified as numerical, categorical or datetime. This step got misclassification down to 0.50%, and everything downstream depends on it.</span></li>
  <li><span><strong>Apply targeted rules</strong>Each type gets its own SQL/NoSQL-style validation rules: format, range, allowed values.</span></li>
  <li><span><strong>Score the rest</strong>An Isolation Forest finds statistical outliers that no rule anticipated. It needs no labels because it isolates points that are easy to separate from the rest.</span></li>
  <li><span><strong>Report</strong>Flagged cells are highlighted in the output workbook, with separate files for identified, missed and over-predicted cells so errors can be reviewed.</span></li>
</ol>

## Measuring it honestly

“It flags things” isn't a result. I evaluated it with a confusion matrix, precision, recall and F1, on three separate datasets:

- **Training set:** 99.5%
- **Unseen dataset:** 99.3%, close to training, which suggests it generalizes rather than memorizes
- Overall **93.8% F1** and **99.6% recall**

For data quality, recall matters most: a missed bad value costs more than a false alarm a person can dismiss in a second.

## Making it usable

I also designed a responsive dashboard so governance stakeholders could explore flagged inconsistencies across **344,000+ records** interactively.
