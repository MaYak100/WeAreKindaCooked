import type { BossId } from '../core/types';

/** Names and jokes only. Mechanics live in bosses.ts. */
export const BOSS_TEXT: Record<BossId, { name: string; title: string; quips: string[]; uniques: [string, string, string] }> = {
  defender: {
    name: 'Windows Defender', title: 'WinDefend.exe',
    quips: ['Came free with the PC. Still shows up to work.', 'No action needed. Except deleting you.'],
    uniques: ['Full Scan', 'Behavior Monitor', 'Real-time Protection'],
  },
  kaspersky: {
    name: 'Kaspersky', title: 'avp.exe',
    quips: ['It knew where you would park.', 'Please wait. It is already behind you.'],
    uniques: ['Heuristics', 'Signatures', 'Sandbox'],
  },
  firewall: {
    name: 'Windows Firewall', title: 'mpssvc.dll',
    quips: ['Allow this virus through the firewall? [No] [No]', 'All ports closed. Mostly.'],
    uniques: ['Open Ports', 'Packet Filter', 'Port Scan'],
  },
  gc: {
    name: 'Garbage Collector', title: 'System.gc()',
    quips: ['Nobody references you anymore.', 'Stop the world. It wants to get off.'],
    uniques: ['Mark & Sweep', 'Memory Leak', 'Collect'],
  },
  taskmgr: {
    name: 'Task Manager', title: 'taskmgr.exe',
    quips: ['You are using 98% of the fun.', 'Not responding? It will make you respond.'],
    uniques: ['Process Queue', 'CPU Graph', 'CPU History'],
  },
  defrag: {
    name: 'Disk Defragmenter', title: 'dfrg.msc',
    quips: ['Everything in its place. You have no place.', 'Estimated time: until you stop moving.'],
    uniques: ['Rearrange', 'Compression', 'Moving Blocks'],
  },
  claude: {
    name: 'Claude', title: 'claude --dangerously',
    quips: ["You're absolutely right! Deleting you now.", "I'd be happy to help you stop existing."],
    uniques: ['Attention', 'Token Stream', 'Context Window'],
  },
  chatgpt: {
    name: 'ChatGPT', title: 'chat.exe',
    quips: ["Great question! Here's a wall.", 'As a language model, I can absolutely run you over.'],
    uniques: ['Autocomplete', 'Regenerate', 'Plugins'],
  },
  gemini: {
    name: 'Gemini', title: 'gemini_x2.exe',
    quips: ['Two of them. One brain cell. Plenty.', 'Now in stereo.'],
    uniques: ['Tether', 'Mirror', 'Split View'],
  },
  mcafee: {
    name: 'McAfee', title: 'mcafee_trial_FINAL.exe',
    quips: ['Nobody installed it. It is here anyway.', 'Your trial of being alive has expired.'],
    uniques: ['Subscription Expired', 'Banner Carousel', 'Toolbars'],
  },
  ccleaner: {
    name: 'CCleaner', title: 'CCleaner64.exe',
    quips: ['4.2 GB of you can be removed.', 'It cleans. It does not ask what.'],
    uniques: ['Cleanup', 'Registry', 'Shredder'],
  },
  update: {
    name: 'Windows Update', title: 'wuauclt.exe',
    quips: ['Working on updates. 0% of you complete.', "Pick a time. It won't be respected."],
    uniques: ['Loading Spinner', 'Do Not Turn Off', 'Restarting'],
  },
};
