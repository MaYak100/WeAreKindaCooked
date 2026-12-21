import type { BossId } from '../core/types';

/** Names and jokes only. Mechanics live in bosses.ts. `own`: the names of BossDef.own, in the same order; `mirror`: the call when the fight turns mirrored. */
export const BOSS_TEXT: Record<BossId, { name: string; title: string; quips: string[]; own: string[]; mirror?: string }> = {
  defender: {
    name: 'Windows Defender', title: 'WinDefend.exe',
    quips: ['Came free with the PC. Still shows up to work.', 'No action needed. Except deleting you.'],
    own: ['Full Scan', 'Behavior Monitor', 'Real-time Protection', 'Shield Pulse', 'Sample Submission'],
  },
  kaspersky: {
    name: 'Kaspersky', title: 'avp.exe',
    quips: ['It knew where you would park.', 'Please wait. It is already behind you.'],
    own: ['Heuristics', 'Signatures', 'Sandbox', 'Behavior Forecast', 'Honeypot'],
  },
  firewall: {
    name: 'Windows Firewall', title: 'mpssvc.dll',
    quips: ['Allow this virus through the firewall? [No] [No]', 'All ports closed. Mostly.'],
    own: ['Open Ports', 'Packet Filter', 'Port Scan', 'Intrusion Detection'],
  },
  gc: {
    name: 'Garbage Collector', title: 'System.gc()',
    quips: ['Nobody references you anymore.', 'Stop the world. It wants to get off.'],
    own: ['Mark & Sweep', 'Memory Leak', 'Collect', 'Debris', 'Event Horizon'],
  },
  taskmgr: {
    name: 'Task Manager', title: 'taskmgr.exe',
    quips: ['You are using 98% of the fun.', 'Not responding? It will make you respond.'],
    own: ['Process Queue', 'CPU Graph', 'CPU History', 'Pipeline'],
  },
  defrag: {
    name: 'Disk Defragmenter', title: 'dfrg.msc',
    quips: ['Everything in its place. You have no place.', 'Estimated time: until you stop moving.'],
    own: ['Rearrange', 'Compression', 'Bad Sectors', 'Locked File'],
  },
  claude: {
    name: 'Claude', title: 'claude --dangerously',
    quips: ["You're absolutely right! Deleting you now.", "I'd be happy to help you stop existing."],
    own: ['Attention', 'Token Stream', 'Context Window', 'Scroll'],
  },
  chatgpt: {
    name: 'ChatGPT', title: 'chat.exe',
    quips: ["Great question! Here's a wall.", 'As a language model, I can absolutely run you over.'],
    own: ['Autocomplete', 'Regenerate', 'Plugins', 'Image Generation'],
  },
  gemini: {
    name: 'Gemini', title: 'gemini_x2.exe',
    quips: ['Two of them. One brain cell. Plenty.', 'Now in stereo.'],
    own: ['Tether', 'Split View', 'Ping Pong', 'Border', 'Scissors', 'Tug of War'], mirror: 'Mirror',
  },
  mcafee: {
    name: 'McAfee', title: 'mcafee_trial_FINAL.exe',
    quips: ['Nobody installed it. It is here anyway.', 'Your trial of being alive has expired.'],
    own: ['Subscription Expired', 'Banner Carousel', 'Toolbars', 'Spin to Win', 'Free Gift'],
  },
  ccleaner: {
    name: 'CCleaner', title: 'CCleaner64.exe',
    quips: ['4.2 GB of you can be removed.', 'It cleans. It does not ask what.'],
    own: ['Cleanup', 'Registry', 'Shredder', 'Drive Wiper', 'Empty Bin'],
  },
  update: {
    name: 'Windows Update', title: 'wuauclt.exe',
    quips: ['Working on updates. 0% of you complete.', "Pick a time. It won't be respected."],
    own: ['Loading Spinner', 'Do Not Turn Off', 'Restarting', 'Downloading', 'Lag'],
  },
};
