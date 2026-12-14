// INFO: the bundled translations, one namespace per screen plus common for
// the states every screen draws (ADR 009). Bundled, so init is synchronous.
import enAiChat from "./en/aiChat.json";
import enAlbum from "./en/album.json";
import enArtist from "./en/artist.json";
import enAuthCallback from "./en/authCallback.json";
import enBugReports from "./en/bugReports.json";
import enCommon from "./en/common.json";
import enExplore from "./en/explore.json";
import enGenre from "./en/genre.json";
import enHome from "./en/home.json";
import enLibrary from "./en/library.json";
import enLogin from "./en/login.json";
import enOnboarding from "./en/onboarding.json";
import enPlayer from "./en/player.json";
import enPlaylist from "./en/playlist.json";
import enProfile from "./en/profile.json";
import enSearch from "./en/search.json";
import enSettings from "./en/settings.json";
import enSignUp from "./en/signUp.json";
import enTabs from "./en/tabs.json";
import enTrackMenu from "./en/trackMenu.json";
import esAiChat from "./es/aiChat.json";
import esAlbum from "./es/album.json";
import esArtist from "./es/artist.json";
import esAuthCallback from "./es/authCallback.json";
import esBugReports from "./es/bugReports.json";
import esCommon from "./es/common.json";
import esExplore from "./es/explore.json";
import esGenre from "./es/genre.json";
import esHome from "./es/home.json";
import esLibrary from "./es/library.json";
import esLogin from "./es/login.json";
import esOnboarding from "./es/onboarding.json";
import esPlayer from "./es/player.json";
import esPlaylist from "./es/playlist.json";
import esProfile from "./es/profile.json";
import esSearch from "./es/search.json";
import esSettings from "./es/settings.json";
import esSignUp from "./es/signUp.json";
import esTabs from "./es/tabs.json";
import esTrackMenu from "./es/trackMenu.json";

export const resources = {
  es: {
    common: esCommon,
    aiChat: esAiChat,
    bugReports: esBugReports,
    album: esAlbum,
    artist: esArtist,
    library: esLibrary,
    login: esLogin,
    signUp: esSignUp,
    authCallback: esAuthCallback,
    home: esHome,
    explore: esExplore,
    genre: esGenre,
    onboarding: esOnboarding,
    player: esPlayer,
    playlist: esPlaylist,
    profile: esProfile,
    search: esSearch,
    settings: esSettings,
    tabs: esTabs,
    trackMenu: esTrackMenu,
  },
  en: {
    common: enCommon,
    aiChat: enAiChat,
    bugReports: enBugReports,
    album: enAlbum,
    artist: enArtist,
    library: enLibrary,
    login: enLogin,
    signUp: enSignUp,
    authCallback: enAuthCallback,
    home: enHome,
    explore: enExplore,
    genre: enGenre,
    onboarding: enOnboarding,
    player: enPlayer,
    playlist: enPlaylist,
    profile: enProfile,
    search: enSearch,
    settings: enSettings,
    tabs: enTabs,
    trackMenu: enTrackMenu,
  },
} as const;

export type Namespace = keyof (typeof resources)["en"];
