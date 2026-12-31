# Reproducibility checklist — [experiment]

## Before training

- [ ] Record the question, baseline, single change, primary metric and aggregation rule.
- [ ] Identify the data release and citation. Check its access conditions, permissions and any required approvals.
- [ ] Document inclusion rules, exclusions, duplicate handling and the unit of analysis.
- [ ] Keep related observations together. Check that training, validation and test groups do not overlap.
- [ ] Keep the exact split manifest in an approved location. Exclude restricted records from public files.
- [ ] Fit normalisation and feature selection on training data only.
- [ ] Define the stopping rule, tuning budget, random seeds and uncertainty analysis in advance.

## During the experiment

- [ ] Record the code revision, package versions, equipment, configuration and launch command.
- [ ] Visually check representative inputs, labels and transformed examples.
- [ ] Log every run, including failures. Document any protocol changes and why they were made.
- [ ] Choose model settings and thresholds using validation data. Freeze them before the test evaluation.

## Results and handover

- [ ] Retain permitted predictions and evaluation code so a second person can reproduce the main table.
- [ ] Report sample counts, exclusions, missing data, variability across runs and relevant limitations.
- [ ] Explain how any paired comparisons and uncertainty estimates respect the sampling unit.
- [ ] Document failures and negative findings alongside improvements.
- [ ] Rebuild the main result in a clean environment. Record differences and any unresolved steps.
- [ ] Before sharing, remove identifiers, credentials, restricted data and private paths. Check redistribution rights.

**Reproduction command**  [Command and working directory]

**Expected output**  [Table, metric and acceptable numerical tolerance]

**Independent check**  [Date, outcome and any remaining differences]
