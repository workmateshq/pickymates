// Statements for Pickymates: one a round, rated from HARD NO (0) to HARD YES (100). Workplace-safe and built to
// split the room. The second list is the Workmates "Would you rather" icebreakers, rewritten as statements.
// Runs in the browser (window.PickymatesStatements) and in Node for tests (require).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PickymatesStatements = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  const STATEMENTS = [
    // ---------- New ----------
    'Pineapple belongs on pizza',
    'Reply-all emails should be a fireable offence',
    'Cereal is a soup',
    'A hot dog is a sandwich',
    'Socks with sandals is a valid fashion choice',
    'Cameras should be on in every video call',
    'Clapping when the plane lands is acceptable',
    'Microwaving fish at work should be against the law',
    'Reclining your seat on a short flight is fine',
    'Leaving a voicemail is basically a crime',
    'Every meeting should end five minutes early',
    'Open-plan offices were a mistake',
    'The office fridge should be emptied every Friday, no exceptions',
    'Toast is better than the bread it came from',
    'Ketchup belongs in the fridge',
    'Milk goes in before the cereal',
    'Every work birthday should come with mandatory cake',
    'Out-of-office replies should be allowed to be funny',
    'Standing desks are mostly for show',
    'Dogs should be allowed in every office',
    'Tea is better than coffee',
    'Exclamation marks in work emails are essential!',
    'Emojis are perfectly professional',
    '"Per my last email" is the rudest phrase in the English language',
    'Friday afternoon is not real working time',
    'Mondays deserve a later start',
    'Background music should play in the office all day',
    'Team-building activities are secretly fun',
    'Karaoke at the work party should be compulsory',
    'Brussels sprouts are delicious',
    'Breakfast for dinner is the best dinner',
    'The window seat beats the aisle seat',
    'Pyjama bottoms count as work-from-home attire',
    'Talking to your plants is completely normal',
    'Every office needs a nap room',
    'Unlabelled food in the office fridge is fair game',
    'Calling someone without texting first is rude',
    'Nobody should ever take the last biscuit',
    'Spoilers have an expiry date',
    'Cats would make better coworkers than dogs',
    'Hold music should be banned',
    'Board games make the best team socials',
    'Small talk is underrated',
    'Mint chocolate tastes like toothpaste',
    'Peanut butter belongs on savoury food',
    '"Let\'s take this offline" really means "never"',
    'The best seat in the office is the one nearest the snacks',
    'Every lift should play music',
    'Putting a reminder in someone else\'s calendar is a power move',
    'Cold pizza is better than hot pizza',

    // ---------- From the Workmates icebreakers ----------
    'I\'d rather speak only in emojis than only in song lyrics',
    'A rewind button for life would be better than a pause button',
    'I\'d rather wear shoes two sizes too big than one size too small',
    'Talking to animals is a better superpower than speaking every language',
    'Four 10-hour days beat five 8-hour days',
    'I\'d rather every drink tasted of garlic than every meal felt like a wet sponge',
    'A keyboard that pops like bubble wrap would make work more fun',
    'A chair that sighs when you sit down would be hilarious, not annoying',
    'I\'d rather be invisible for a day than fly for an hour',
    'I\'d rather have damp socks forever than an itchy tag I can\'t cut off',
    'Memorising any book instantly is a better skill than talking to fish',
    'Breathing underwater is a better superpower than surviving in space',
    'Nonstop hiccups would be worse than nonstop sneezing',
    'I\'d rather fight one horse-sized duck than 100 duck-sized horses',
    'I\'d rather bathe one hippo-sized cat than herd 50 cat-sized hippos',
    'I\'d rather be sticky forever than itchy forever',
    'Squeaky stationery would ruin my whole day',
    'Exploring the deep ocean is more exciting than exploring Mars',
    'A world without music would be worse than a world without movies',
    'A parrot that spoils every TV show would be the worst pet ever',
    'A treehouse is a better home than an underwater dome',
    'I\'d rather travel only by train than only by boat',
    'Visiting every country once beats visiting your favourite one ten times',
    'I\'d rather live where it\'s always daytime than always night',
    'A toilet that could talk would be worse than one that could watch',
    'I could live without pillows more easily than without blankets',
    'I could survive a month eating only yellow food',
    'I\'d rather eat Hawaiian pizza for a month than never eat pizza again',
    'I\'d rather eat cold soup for a year than burnt toast for a year',
    'Food that\'s slightly too salty is better than slightly too bland',
    'I\'d rather eat everything with chopsticks than with a soup spoon',
    'Giving up cheese would be easier than giving up chocolate',
    'A spoonful of hot mustard is a fine way to start the day',
    'I\'d rather eat a raw onion like an apple than drink pickle juice',
    'A car that only reverses would be better than one that only turns left',
    'Having your lunch stolen is worse than stealing someone\'s by mistake',
    'Stepping on Lego is worse than stepping in a wet patch in socks',
    'Burnt toast is better than soggy toast',
    'Pickle juice is a perfectly good drink',
  ];

  // Fisher-Yates shuffle of 0..n-1 with an injectable random source (tests use a seeded one).
  function shuffledIndexes(n, random = Math.random) {
    const out = [...Array(n).keys()];
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  return { STATEMENTS, shuffledIndexes };
});
