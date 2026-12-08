  function trialAction(action, id) {
    if (!campaign?.trial || !state.started || state.busy || window.AlchemyInteractionBusy
      || window.AlchemyScene2D?.busy || window.AlchemyScene2D?.held) return false;
    const run = campaign.trial, e = campaign.economy;
    if (action === 'material') {
      if (!trial.playing(campaign) || !state.pillEnded || e.stock[0] <= 0) return false;
      if (!economyAction('reservePack', 0)) return false;
      startNewPill();
      return !state.pillEnded;
    }
    if (action === 'premium') {
      const price = trial.premiumPrice(campaign.day);
      if (!trial.playing(campaign) || !state.pillEnded || run.premiumUsed || e.coins < price || e.pills.length >= trial.shelfLimit) return false;
      e.coins -= price;
      run.premiumUsed = true;
      state.trialPremium = true;
      state.attempt = 0;
      state.roundEnded = false;
      startNewPill();
      delete state.trialPremium;
      persistProgress();
      return !state.pillEnded;
    }
    if (action === 'tribute' || action === 'exchange') {
      if (!trial.deposit(campaign, action, id)) return false;
      window.dispatchEvent(new CustomEvent('alchemy:inventory-action', {detail:{kind:action,id}}));
    } else if (action === 'settle') {
      if (!trial.playing(campaign) || !state.pillEnded) return false;
      trial.settle(campaign);
      window.AlchemyGameFeel?.emit('settle', {day: campaign.day, tier:'medium'});
    } else if (action === 'advance') {
      if (!trial.advance(campaign)) return false;
      state.pillEndReason = 'waiting';
      window.dispatchEvent(new Event('alchemy:order'));
    } else if (action === 'buy') {
      if (!trial.buy(campaign, id)) return false;
    } else if (action === 'refresh') {
      if (!trial.refresh(campaign)) return false;
    } else return false;
    render();
    return true;
  }
