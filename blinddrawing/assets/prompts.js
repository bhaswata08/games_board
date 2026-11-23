// Prompt data for Blind Drawing. Pure data, no logic.
// Each pack has prompts in three tiers: easy (one object), medium (more parts),
// hard (actions, scenes, situations). Tone: adult party, cheeky, never explicit.
window.BD_DATA = {
  packs: [
    {
      id: "classic",
      name: "Classics",
      emoji: "🎨",
      desc: "Everyday stuff anyone can (badly) draw",
      on: true,
      easy: ["Sun", "House", "Fish", "Banana", "Tree", "Umbrella", "Ice cream cone", "Star", "Car", "Balloon", "Cat", "Apple", "Flower", "Heart", "Moon", "Snake", "Cloud", "Key", "Clock", "Book", "Cup of tea", "Glasses", "Shoe", "Mushroom", "Ladder", "Candle", "Pizza slice", "Envelope", "Spoon", "Kite"],
      medium: ["Giraffe", "Octopus", "Bicycle", "Castle", "Snowman", "Rocket", "Spider web", "Guitar", "Dinosaur", "Lighthouse", "Robot", "Hot air balloon", "Pirate ship", "Elephant", "Windmill", "Scarecrow", "Mermaid", "Dragon", "Treasure chest", "Volcano", "Peacock", "Helicopter", "Camel", "Ferris wheel", "Tortoise", "Crab", "Unicorn", "Wizard", "Lion", "Igloo"],
      hard: ["Haunted house", "Traffic jam", "Birthday party", "Banana peel slip", "Sneezing", "Dentist visit", "Shark attack", "Alien abduction", "Fishing", "Juggling", "Skydiving", "Building a sandcastle", "Walking the dog", "A rainy day", "Bank robbery", "Circus", "Camping trip", "Zombie apocalypse", "Magic trick", "Roller coaster"]
    },
    {
      id: "adulting",
      name: "Adulting",
      emoji: "💼",
      desc: "Bills, bosses and back pain",
      on: true,
      easy: ["Coffee mug", "Laptop", "Alarm clock", "Credit card", "Wine glass", "Pillow", "Tax form", "Briefcase", "Sofa", "Car keys", "Pill bottle", "Rent cheque"],
      medium: ["Back pain", "Monday morning", "Hangover", "Office chair", "Bad haircut", "Gym membership", "Pay day", "Weekend", "Spam call", "Wi-Fi signal", "Group chat", "Empty fridge"],
      hard: ["Pointless meeting", "Pretending to work", "Stuck in lift", "Reply all", "Forgetting someone's name", "Assembling flat-pack furniture", "Waiting for delivery", "Calling in sick", "Parallel parking", "Doing taxes", "A job interview", "Phone lost in sofa", "Sleeping in meeting", "3 a.m. overthinking", "Your card getting declined"]
    },
    {
      id: "party",
      name: "Party Animals",
      emoji: "🍻",
      desc: "Nights out you'd rather forget",
      on: true,
      easy: ["Beer mug", "Disco ball", "Cocktail", "Pizza box", "Dance floor", "Bottle opener", "Taxi", "Kebab", "Party hat", "Shot glass"],
      medium: ["Karaoke", "DJ", "Bouncer", "Beer belly", "Walk of shame", "Photo booth", "Pub quiz", "Ex at the party", "Drunk text", "Midnight snack"],
      hard: ["Dancing on a table", "Lost one shoe", "Crying at a party", "Doing the limbo", "Asleep in a taxi", "The bar's last orders", "Drunk wedding uncle", "Sneaking home drunk", "Arm wrestling", "Moonwalking", "Proposing in a restaurant", "Puking in a plant"]
    },
    {
      id: "dating",
      name: "Love & Disasters",
      emoji: "💘",
      desc: "Romance, mostly gone wrong",
      on: true,
      easy: ["Rose", "Kiss", "Ring", "Love letter", "Candlelit dinner", "Chocolate box", "Cupid", "Wedding cake", "Lipstick", "Broken heart"],
      medium: ["Blind date", "Honeymoon", "Third wheel", "Swiping left", "Friend zone", "Love bite", "Bridezilla", "Speed dating", "Serenade"],
      hard: ["Getting ghosted", "Meeting the parents", "Being dumped by text", "Running into your ex", "Disastrous first date", "Stalking your crush online", "Splitting the bill", "Liking an ex's photo", "Fighting over the remote", "Snoring partner", "Proposal rejected in public", "Hiding from your date", "Mother-in-law"]
    },
    {
      id: "desi",
      name: "Desi Life",
      emoji: "🛺",
      desc: "Chai, cricket and chaos",
      on: true,
      easy: ["Samosa", "Chapati", "Diya", "Cricket bat", "Chai", "Mango", "Auto-rickshaw", "Pressure cooker", "Rangoli", "Coconut", "Bangles", "Laddoo"],
      medium: ["Taj Mahal", "Pichkari", "Wedding band baaja", "Rickshaw driver", "Sari", "Tiffin box", "Elephant at a temple", "Monsoon", "Paan", "Bollywood dance", "Ceiling fan", "Street dog"],
      hard: ["Nosy aunty", "Haggling for vegetables", "Indian wedding dance-off", "Power cut during cricket", "Crowded local train", "Flying chappal", "Relatives on the sofa", "Cow blocking traffic", "Uncle forwarding WhatsApp messages", "Guests-only plates", "Hiding the report card", "Diwali crackers going wrong"]
    },
    {
      id: "pop",
      name: "Pop Culture & Places",
      emoji: "🌍",
      desc: "Famous things everyone knows",
      on: true,
      easy: ["Eiffel Tower", "Pyramid", "Statue of Liberty", "Football", "Crown", "Trophy", "Superhero cape", "Ghost", "Vampire", "Selfie"],
      medium: ["Leaning Tower of Pisa", "Great Wall of China", "Mount Everest", "The Moon landing", "Santa Claus", "Tooth fairy", "Mummy", "Ninja", "Cowboy", "Astronaut"],
      hard: ["Influencer taking a selfie", "A reality-show breakup", "Viral cat video", "A superhero doing laundry", "Paparazzi chasing a celebrity", "An unboxing video", "A penalty shootout", "A Mexican wave", "Gym mirror selfie", "A podcast recording"]
    },
    {
      id: "gross",
      name: "Gross & Weird",
      emoji: "🤢",
      desc: "Mildly disgusting, maximally funny",
      on: false,
      easy: ["Fart", "Booger", "Toilet", "Sweaty armpit", "Smelly sock", "Cockroach", "Pimple", "Toilet plunger", "Burp", "Rat"],
      medium: ["Bad breath", "Hairy back", "Ingrown toenail", "Food stuck in teeth", "Dandruff", "Mosquito bite", "Wedgie", "Belly button lint", "Mouldy bread", "Monobrow"],
      hard: ["Clogged toilet", "Stepping in dog poo", "Wet toilet seat", "Sneezing on someone's food", "Double-dipping", "Smelling your own socks", "Hair in food", "Pigeon poop attack"]
    }
    ,{
      id: "afterdark",
      name: "After Dark",
      emoji: "🌶️",
      desc: "Cheeky innuendo and dark jokes. Adults only.",
      on: false,
      easy: ["Handcuffs", "Fluffy handcuffs", "Whipped cream", "Eggplant emoji", "Peach emoji", "Bra on a fan", "Pole dancer", "High heels", "Tinder flame", "Lipstick on a collar"],
      medium: ["Skinny dipping", "Morning breath kiss", "Hickey at interview", "Bachelor party", "Love handles", "Spanx", "Hot tub", "Speedo tan line", "Mid-life crisis", "Divorce lawyer", "Evil twin", "Your own funeral", "Divorce papers"],
      hard: ["Parents walk in", "Sexting the wrong person", "Netflix and chill", "Sneaking out at dawn", "Exposed search history", "Caught by the dog", "Mystery morning bedmate", "Nudist beach volleyball", "Boss sees dating profile", "Explaining a hickey", "Swimsuit lost in wave", "Faking your own death", "Burying a body", "A wedding objection", "Stripper cop", "Hangover cure", "Sugar daddy"],
      twists: [
        { emoji: "🎷", text: "Everyone hums sexy saxophone music while you draw." },
        { emoji: "🙈", text: "The player on your left covers your eyes." },
        { emoji: "😏", text: "Narrate your drawing in a seductive voice." }
      ]
    }
  ],

  // Random combos for Chaos mode: "<adjective> <noun>"
  chaos: {
    adjectives: ["Angry", "Sleepy", "Drunk", "Haunted", "Tiny", "Giant", "Flying", "Hungry", "Exploding", "Crying", "Dancing", "Grumpy", "Bald", "Two-headed", "Sunburnt", "Frozen", "Burning", "Upside-down", "Skinny", "Fat", "Winged", "Royal", "Zombie", "Robot", "Baby", "Pregnant", "Spotted", "Striped"],
    nouns: ["Banana", "Toaster", "Volcano", "Grandma", "Shark", "Potato", "Robot", "Cactus", "Pigeon", "Snowman", "Pineapple", "Octopus", "Vampire", "Goldfish", "Penguin", "Cloud", "Sandwich", "Giraffe", "Rocket", "Tortoise", "Mermaid", "Teapot", "Unicorn", "Snail", "Broccoli", "Llama", "Pirate", "Sloth"]
  },

  // How the drawer has to draw
  challenges: [
    { id: "eyes", emoji: "🙈", title: "Eyes Closed", text: "Close your eyes and keep them shut!" },
    { id: "hand", emoji: "✋", title: "Wrong Hand", text: "Use your non-dominant hand. No cheating." },
    { id: "both", emoji: "💀", title: "Full Blind", text: "Eyes closed AND wrong hand. Good luck." }
  ],

  // Extra twist that may apply on top of the challenge
  twists: [
    { emoji: "〰️", text: "Don't lift the crayon. One continuous line." },
    { emoji: "✊", text: "Hold the crayon in your fist like a toddler." },
    { emoji: "🙃", text: "Draw it upside down." },
    { emoji: "🦩", text: "Stand on one leg the whole time." },
    { emoji: "🔁", text: "Swap hands every 10 seconds." },
    { emoji: "🤏", text: "Draw it as tiny as possible." },
    { emoji: "🐢", text: "Draw in slow motion." },
    { emoji: "🎤", text: "Hum a song while you draw. No talking." },
    { emoji: "🦶", text: "Crayon between your toes. Seriously." },
    { emoji: "🧏", text: "Arm straight out, draw from the shoulder." },
    { emoji: "🌀", text: "Spin around 3 times before you start." }
  ],

  // Shown after a round. Split by outcome.
  verdicts: {
    guessed: ["Picasso would be proud. Or confused.", "Somehow, against all odds.", "That was either genius or luck.", "The art world is shaking.", "Frame it. Immediately.", "Nobody knows how that worked.", "Museum quality. For a very small museum."],
    missed: ["Is that a horse or a toaster?", "Picasso is crying.", "Your crayon deserves an apology.", "Abstract art. Very abstract.", "That's a war crime against paper.", "Even you don't know what that is.", "Bold choice. Wrong, but bold.", "The paper filed a complaint."]
  }
};
