const put = (o, p, v) => { const k = p.split('.'); k.slice(0, -1).reduce((x, y) => x[y] = x[y] || {}, o)[k.at(-1)] = v; };
function sample(extra = {}) { // invented figures of an invented person
  const o = {}, P = (p, v) => put(o, p, v);
  P('Form_ITR3.AssessmentYear', '2026'); P('PartA_GEN1.PersonalInfo.DOB', '1975-05-05'); P('PartA_GEN1.FilingStatus', { ReturnFileSec: 11, ResidentialStatus: 'RES', ItrFilingDueDate: '2026-08-31', F10IEACurrAYOldRegime: 'N' }); P('Verification.Date', '2026-08-29');
  P('ScheduleS.TotalGrossSalary', 2475000); P('ScheduleS.AllwncExtentExemptUs10', 100000); P('ScheduleS.AllwncExemptUs10.AllwncExemptUs10Dtls', [{ SalNatureDesc: '10(10AA)', SalOthAmount: 100000 }]);
  P('ScheduleHP.PropertyDetails', [{ ifLetOut: 'L', Rentdetails: { IncomeOfHP: 84000 } }]);
  P('TradingAccount.TurnoverFutureTrd', 5000000); P('TradingAccount.IncomeFutureTrd', -400000); P('TradingAccount.TurnoverIntradayTrd', 90000); P('TradingAccount.IncomeIntradayTrd', 20000);
  P('ITR3ScheduleBP.BusinessIncOthThanSpec.NetPLBusOthThanSpec7A7B7C', -450000); P('ITR3ScheduleBP.SpecBusinessInc.AdjustedPLFrmSpecuBus', 15000);
  P('ScheduleCGFor23.ShortTermCapGainFor23.EquityMFonSTT', [{ EquityMFonSTTDtls: { CapgainonAssets: 150000 } }]); P('ScheduleCGFor23.ShortTermCapGainFor23.TotalSTCG', 160000);
  P('ScheduleCGFor23.LongTermCapGain23.SaleOfEquityShareUs112A.CapgainonAssets', 300000); P('ScheduleCGFor23.LongTermCapGain23.TotalLTCG', 300000);
  P('ScheduleOS.IncOthThanOwnRaceHorse', { IntrstFrmSavingBank: 10000, IntrstFrmTermDeposit: 200000, DividendGross: 40000, BalanceNoRaceHorse: 250000 });
  P('ScheduleCFL.TotalOfBFLossesEarlierYrs.LossSummaryDetail', { BusLossOthThanSpecLossCF: 70000 });
  P('ScheduleVIA.DeductUndChapVIA', { Section80CCDEmployer: 50000, TotalChapVIADeductions: 50000 });
  P('PartB_TTI.TaxPaid.TaxesPaid', { TDS: 300000, AdvanceTax: 40000, SelfAssessmentTax: 5000, TCS: 0, TotalTaxesPaid: 345000 });
  P('ScheduleIT.TaxPayment', [{ DateDep: '2025-09-10', Amt: 40000 }, { DateDep: '2026-08-28', Amt: 5000 }]); P('PartB-TI.TotalIncome', 2500000);
  for (const k in extra) P(k, extra[k]); return { ITR: { ITR3: o } };
}
module.exports = { sample };
