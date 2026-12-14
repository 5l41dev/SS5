// What changed in each version, for the full-screen What's New after an
// update (ui/whatsnew.js; app.js shows it once per version, after the cold
// boot, to someone who updated). Only versions with notes here get one.
// The text is English, translated like the rest of the interface (t()).

export const NOTES = {
  '1.0.3': {
    from: '1.0.0',
    sections: [
      {
        id: 'highlights',
        icon: 'sparkle',
        title: 'Your Profile',
        items: [
          ['A Profile Like the PS5', 'Trophy level, most played, games, friends and About Me. Change your name, picture and banner.'],
          ['Online Status', 'Online, Busy or Appear Offline. Busy holds back pop-ups, like Do Not Disturb.'],
        ],
      },
      {
        id: 'friends',
        icon: 'friends',
        title: 'Friends and Game Base',
        items: [
          ['No Key Needed', 'Your Steam friends show up without a Steam Web API key.'],
          ['Game Base', 'In the Control Center, and full screen with Parties, Friends, Friend Requests and Search.'],
          ['Friends’ Profiles', 'See what your friends play, how long and since when they’re on Steam.'],
        ],
      },
      {
        id: 'system',
        icon: 'power',
        title: 'And More',
        items: [
          ['Trophies', 'Steam achievements as PS5 trophies, graded by how rare they are.'],
          ['Accessibility', 'Night light, colour filters, reduce motion and high contrast in Settings › Accessibility.'],
        ],
      },
    ],
  },
  '2.0.0': {
    from: '1.0.0',
    sections: [
      {
        id: 'highlights',
        icon: 'sparkle',
        title: 'Steam Station 5',
        items: [
          ['Your Steam Library', 'Every game you own is in the Game Library. Installed games are on the home screen.'],
          ['Sign In with Steam', 'Sign in through Steam’s own page. Your name and picture come from your Steam profile.'],
          ['More Than One Account', 'Add every Steam account you use on this PC and pick one on the welcome screen.'],
        ],
      },
      {
        id: 'games',
        icon: 'download',
        title: 'Playing and Installing',
        items: [
          ['Play', 'Starting a game hands it to Steam, which opens it as usual.'],
          ['Install', 'Download a game from its page. Steam installs it and SS5 shows how far along it is.'],
        ],
      },
      {
        id: 'system',
        icon: 'power',
        title: 'System',
        items: [
          ['Start with Windows', 'Turn it on in the Power menu or in Settings › System.'],
          ['Stays on Your PC', 'Accounts, settings and pictures are saved on this PC only.'],
        ],
      },
    ],
  },
};

/** This version's notes, or null. */
export function notesFor(version) {
  return NOTES[version] || null;
}
