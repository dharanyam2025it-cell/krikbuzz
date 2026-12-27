export const DEMO_TEAMS = {
  teamA: {
    name: 'Mumbai Mavericks',
    shortName: 'MUM',
    color: '#38bdf8',
    batters: [
      'R. Sharma',
      'I. Kishan',
      'S. Yadav',
      'T. Varma',
      'H. Pandya',
      'T. David',
      'N. Wadhera',
      'P. Chawla',
      'J. Bumrah',
      'G. Coetzee',
      'A. Madhwal',
    ],
    bowlers: ['J. Bumrah', 'H. Pandya', 'G. Coetzee', 'P. Chawla', 'A. Madhwal'],
  },
  teamB: {
    name: 'Chennai Chargers',
    shortName: 'CHE',
    color: '#facc15',
    batters: [
      'R. Gaikwad',
      'D. Conway',
      'R. Ravindra',
      'S. Dube',
      'D. Mitchell',
      'M. Dhoni',
      'R. Jadeja',
      'S. Thakur',
      'D. Chahar',
      'M. Pathirana',
      'M. Rahman',
    ],
    bowlers: ['D. Chahar', 'M. Pathirana', 'R. Jadeja', 'S. Thakur', 'M. Rahman'],
  },
};

export const SECONDARY_TEAMS = {
  teamA: {
    name: 'India Blues',
    shortName: 'IND',
    color: '#3b82f6',
    batters: [
      'Y. Jaiswal',
      'S. Gill',
      'V. Kohli',
      'R. Pant',
      'K. Rahul',
      'R. Singh',
      'A. Patel',
      'K. Yadav',
      'M. Shami',
      'A. Singh',
      'M. Siraj',
    ],
    bowlers: ['M. Shami', 'A. Singh', 'M. Siraj', 'K. Yadav', 'A. Patel'],
  },
  teamB: {
    name: 'Bengaluru Blazers',
    shortName: 'BLR',
    color: '#f43f5e',
    batters: [
      'F. du Plessis',
      'G. Maxwell',
      'R. Patidar',
      'C. Green',
      'D. Karthik',
      'M. Lomror',
      'A. Rawat',
      'K. Sharma',
      'M. Siraj',
      'L. Ferguson',
      'Y. Dayal',
    ],
    bowlers: ['L. Ferguson', 'Y. Dayal', 'G. Maxwell', 'K. Sharma', 'C. Green'],
  },
};

export function getTeamByShortName(match, shortName) {
  if (match.teamA.shortName === shortName) return match.teamA;
  return match.teamB;
}

export function getOtherTeam(match, shortName) {
  if (match.teamA.shortName === shortName) return match.teamB;
  return match.teamA;
}
