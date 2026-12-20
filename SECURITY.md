# Security

Director Review Board is a single-user local application, not a multi-user or internet-facing service. Bind only to loopback. Other local processes are not authenticated. Import only trusted project and annotation files. Browser-only mode does not use server-side validation or HTTP security headers.

The server checks Host and Origin, restricts static routes and media paths, rejects symbolic links in checked paths, and limits individual uploads. These controls are not a complete security boundary against local attackers. Container signatures do not validate entire videos. There is no total storage quota or independent security audit.

Report vulnerabilities privately to the repository maintainer; avoid including private project files or credentials in public issues. A dedicated reporting channel has not yet been established.
