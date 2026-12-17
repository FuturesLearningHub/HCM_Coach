# HCM Coach 1.0: what it can and cannot do

**It cannot see or change any web page.** It has no access to Oracle, UKG or any other site:
no host permissions and no content script. It only shows its own side panel.

## Permissions

| Permission | Why |
|---|---|
| `sidePanel` | To open in Chrome's side panel |
| `storage` | To keep, on this computer only: the last copy of the processes, recently opened processes, the processes you confirmed worked, and the Ask access code |

## Network

| Address | What for | What is sent |
|---|---|---|
| `hcmacademy-two.vercel.app` | Reads the HCM Academy pages and screenshots | Nothing but the page requests |
| `player.vimeo.com` | Plays the process videos | The video request (Vimeo's "do not track" is on) |
| `hcm-coach.vercel.app/api/coach` | Ask | The question you type, the open process's name, the last few messages of the chat, and the access code |

Ask's server removes emails, SSNs, phone numbers and long digit strings before the question goes to
the AI (Vanderbilt Amplify). It answers only from the HCM Academy processes, and nothing is stored.

"Did these steps work?" sends nothing by itself. "No" opens an email in your own Outlook for you to
review and send. Links to Oracle documentation and to HCM Academy open in a normal browser tab.

The build checks that the code contains no other web addresses.
