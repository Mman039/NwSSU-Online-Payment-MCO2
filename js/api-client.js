// ================================================================
// FILE: api-client.js
// Purpose: This shared file sends browser requests to the server and reads JSON responses.
// The comments below explain the main functions and browser actions.
// ================================================================

// Sends same-site requests to the application API and includes the session
// cookie. It turns server error responses into readable JavaScript errors.
(function() {
    // This function runs the 'request' operation.
    async function request(url, options = {}) {
        const headers = new Headers(options.headers || {});
        const requestOptions = {
            ...options,
            credentials: "same-origin",
            headers: headers
        };

        if (options.body !== undefined && typeof options.body !== "string") {
            headers.set("Content-Type", "application/json");
            requestOptions.body = JSON.stringify(options.body);
        }

        const response = await fetch(url, requestOptions);
        const contentType = response.headers.get("content-type") || "";
        const body = contentType.includes("application/json")
            ? await response.json()
            : await response.text();

        if (!response.ok) {
            const message = body && typeof body === "object" && body.error
                ? body.error
                : "The request could not be completed.";
            throw new Error(message);
        }

        return body;
    }

    window.Api = { request: request };
})();
