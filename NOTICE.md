# Notices and attribution

Candify is released under the GNU Affero General Public License v3.0 (see `LICENSE`).

Candify builds on the following projects. Their copyright and licence terms are preserved. Each package's own licence file ships inside the npm package that the build copies from, and the licence headers in the copied files are left intact.

| Component | Version | Used for | Licence notes |
| --- | --- | --- | --- |
| [Scramjet](https://github.com/MercuryWorkshop/scramjet) | 1.1.0 | KandiKane and the original Scramjet engine | Package metadata says MIT, the bundled LICENSE file is AGPL-3.0. Candify treats it as AGPL-3.0, which matches Candify's own licence. |
| [Ultraviolet](https://github.com/titaniumnetwork-dev/Ultraviolet) | 3.2.10 | The original Ultraviolet engine | Package metadata says MIT, the bundled LICENSE file is AGPL-3.0. Treated as AGPL-3.0. |
| [bare-mux](https://github.com/MercuryWorkshop/bare-mux) | 2.1.9 | Transport multiplexer shared by all engines | MIT |
| [libcurl-transport](https://github.com/MercuryWorkshop/libcurl-transport) | 1.5.2 | Wisp client with in-browser TLS | AGPL-3.0 |
| [epoxy-transport](https://github.com/MercuryWorkshop/epoxy-transport) | 3.0.2 | Alternative Wisp client | AGPL-3.0 |
| [Speedster](https://github.com/ScratchyGH/speedster) | n/a | The project Candify evolved from. The Wisp server, fork patches and browser UI were written for Speedster and are reused here. | AGPL-3.0 |
| [InvisiProxy](https://github.com/QuiteAFancyEmerald/InvisiProxy) | n/a | Not bundled. Supported as an external Wisp endpoint you host yourself. | See its repository |

Because Candify serves modified AGPL software over a network, the corresponding source for any deployment must be offered to its users. Keep the repository link visible in the interface (the new tab page and Settings, About do this).

The alternative engines (Scramjet and Ultraviolet) are copied from their npm packages at build time and are not patched. Only KandiKane's Scramjet copy is patched, and every patch is listed in `docs/MODIFICATIONS.md`.
