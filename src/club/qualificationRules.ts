/** The published cross-pool rule; mirrors crossPoolOrder without changing completed events. */
export function qualificationRules(equalMatches: boolean): string {
  return (equalMatches
    ? 'Most wins, then total points difference, then total points scored, then original seed.'
    : 'For unequal numbers of matches: wins divided by matches played, then points difference per match, then points scored per match, then original seed.')
    + ' Points difference means points scored minus points conceded across all pool matches. Places remain provisional until all pool matches finish.';
}
