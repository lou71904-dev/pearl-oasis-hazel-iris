/** Moments in space exploration. Every video is on the official channel of the agency or company that did it. */
export type Moment = { id: string; year: string; title: string; who: string; yt: string; /** the part shown when they play back to back, in seconds */ cut: [number, number] | null; /** where it happened */ at?: [world: string, place: string] };
export const MOMENTS: Moment[] = [
  { id: "apollo-11-launch", year: "1969", title: "Apollo 11 lifts off", who: "NASA", yt: "uM7HD7CAswc", cut: [110, 160], at: ["earth", "Kennedy pad 39A"] },
  { id: "apollo-11-moon", year: "1969", title: "First steps on the Moon", who: "NASA", yt: "RoyhRUKyBXo", cut: [20, 80], at: ["moon", "Apollo 11"] },
  { id: "titan", year: "2005", title: "Landing on Titan, the farthest landing ever", who: "NASA JPL", yt: "JB0la1xSFcg", cut: [60, 110], at: ["titan", "Huygens landing site"] },
  { id: "curiosity", year: "2012", title: "Curiosity lands on Mars", who: "NASA JPL", yt: "N9hXqzkH7YA", cut: [90, 150], at: ["mars", "Curiosity"] },
  { id: "philae", year: "2014", title: "Landing on a comet (animation)", who: "ESA", yt: "BzfJlXHiagw", cut: [5, 50] },
  { id: "falcon-landed", year: "2015", title: "The first rocket to come back and land", who: "SpaceX", yt: "ANv5UfZsvZQ", cut: [45, 110], at: ["earth", "Landing Zone 1"] },
  { id: "cassini", year: "2017", title: "Cassini's last dive into Saturn", who: "NASA JPL", yt: "xrGAQCq9BMU", cut: [140, 205] },
  { id: "falcon-heavy", year: "2018", title: "Falcon Heavy sends a car to space", who: "SpaceX", yt: "A0FZIwabctw", cut: [30, 105], at: ["earth", "Kennedy pad 39A"] },
  { id: "perseverance", year: "2021", title: "Perseverance touches down, filmed by itself", who: "NASA", yt: "4czjS9h4Fpg", cut: [120, 195], at: ["mars", "Perseverance"] },
  { id: "ingenuity", year: "2021", title: "First flight on another planet", who: "NASA JPL", yt: "GNgrXCmhSak", cut: [5, 50], at: ["mars", "Perseverance"] },
  { id: "webb", year: "2021", title: "The Webb telescope launches (full broadcast)", who: "NASA", yt: "7nT7JGZMbtM", cut: null, at: ["earth", "Guiana Space Centre"] },
  { id: "artemis-1", year: "2022", title: "Artemis I: back to the Moon", who: "NASA", yt: "mYTvg2abusc", cut: [5, 60], at: ["earth", "Kennedy pad 39B"] },
  { id: "starship-catch", year: "2024", title: "A tower catches a falling rocket", who: "SpaceX", yt: "hI9HQfCAw64", cut: [60, 140], at: ["earth", "Starbase"] },
  { id: "artemis-2", year: "2026", title: "Artemis II: people head for the Moon again", who: "NASA", yt: "_eeZQw9PBc0", cut: [5, 65], at: ["earth", "Kennedy pad 39B"] },
  { id: "artemis-2-home", year: "2026", title: "The Artemis II crew comes home", who: "NASA", yt: "AYSE6QLigik", cut: [5, 60], at: ["earth", "Johnson Space Center"] },
];
export const REEL = MOMENTS.filter((m) => m.cut);
export const momentOf = (id: string) => MOMENTS.find((m) => m.id === id);
/** The player's address. Cut short for the reel, whole when you pick one yourself. */
export const playerOf = (m: Moment, short: boolean, sound = false) => `https://www.youtube-nocookie.com/embed/${m.yt}?autoplay=1&mute=${sound ? 0 : 1}&rel=0&modestbranding=1&playsinline=1&enablejsapi=1${short && m.cut ? `&start=${m.cut[0]}&end=${m.cut[1]}` : ""}`;
