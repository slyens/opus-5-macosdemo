/* ============================================================
   App registry
   ============================================================ */

import { registerApp } from '../wm.js';

import { finderApp } from './finder.js';
import { terminalApp } from './terminal.js';
import { texteditApp, notesApp, remindersApp, stickiesApp, calculatorApp } from './productivity.js';
import { settingsApp } from './settings.js';
import { safariApp, mailApp, messagesApp, facetimeApp } from './web.js';
import { musicApp, photosApp, previewApp, podcastsApp, tvApp, voiceMemosApp, photoBoothApp } from './media.js';
import { calendarApp, clockApp, weatherApp, mapsApp, contactsApp, chessApp, freeformApp,
         appStoreApp, stocksApp, dictionaryApp, booksApp, newsApp, homeApp, findMyApp,
         shortcutsApp, journalApp } from './misc.js';
import { activityMonitorApp, diskUtilityApp, systemInfoApp, consoleApp, screenshotApp,
         fontBookApp, colorMeterApp, timeMachineApp } from './utilities.js';

export function registerAllApps() {
  [
    finderApp, safariApp, mailApp, messagesApp, facetimeApp,
    calendarApp, remindersApp, notesApp, contactsApp, mapsApp,
    photosApp, previewApp, musicApp, podcastsApp, tvApp, newsApp, booksApp,
    weatherApp, stocksApp, clockApp, homeApp, findMyApp, journalApp,
    freeformApp, shortcutsApp, dictionaryApp, chessApp, stickiesApp,
    calculatorApp, texteditApp, terminalApp, appStoreApp, settingsApp,
    voiceMemosApp, photoBoothApp,
    activityMonitorApp, diskUtilityApp, systemInfoApp, consoleApp,
    screenshotApp, fontBookApp, colorMeterApp, timeMachineApp,
  ].forEach(registerApp);
}
