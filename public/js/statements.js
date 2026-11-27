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
    'Speaking only in emojis beats speaking only in song lyrics',
    'A rewind button for life beats a pause button',
    'Shoes two sizes too big beat shoes one size too small',
    'Talking to animals beats speaking every human language',
    'Four 10-hour days beat five 8-hour days',
    'Every drink tasting of garlic beats every food feeling like a wet sponge',
    'Typing that sounds like bubble wrap beats a spacebar that plays an air horn',
    'A chair that sighs when you sit beats a desk that slowly slides away',
    'Being invisible for a day beats flying for an hour',
    'Damp socks forever beat an itchy tag you can never cut off',
    'Memorising any book beats talking to sea creatures',
    'Breathing underwater beats surviving in space without a suit',
    'Nonstop hiccups beat nonstop sneezing',
    'One horse-sized duck is easier to fight than 100 duck-sized horses',
    'Herding 50 cat-sized hippos beats bathing one hippo-sized cat',
    'Being sticky forever beats being itchy forever',
    'Pens that bend like noodles beat notebooks that screech like rusty hinges',
    'Exploring the deepest ocean beats exploring Mars',
    'A world without music is better than a world without movies',
    'A lizard that gives career advice beats a parrot that spoils TV shows',
    'A treehouse beats an underwater dome',
    'Travelling only by train beats travelling only by boat',
    'Visiting every country once beats your favourite country ten times',
    'A city where it\'s always daytime beats one where it\'s always night',
    'A toilet that can hear is worse than a toilet that can see',
    'Giving up blankets is easier than giving up pillows',
    'An all-yellow diet beats an all-green diet',
    'Hawaiian pizza for a month beats never eating pizza again',
    'Cold soup for a year beats burnt toast for a year',
    'Slightly too salty beats slightly too bland',
    'Eating everything with chopsticks beats eating everything with a soup spoon',
    'Giving up cheese is easier than giving up chocolate',
    'Hot mustard every morning beats a shot of vinegar every night',
    'Food that tastes of charcoal beats drinks that taste of petrol',
    'Eating a raw onion like an apple beats drinking a glass of pickle juice',
    'A car that only reverses beats a car that only drives in circles',
    'Having your lunch stolen is worse than eating someone else\'s by mistake',
    'Stepping on a Lego brick is worse than wet carpet in clean socks',
    'Burnt toast beats soggy toast',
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
