// Controls the staff dashboard sections and its request forms. Data changes
// are sent to the server, which checks permissions and saves the results.
const sidebarLinks = document.querySelectorAll(".sidebar-link");
const contentSections = document.querySelectorAll(".content-section");

function showSection(sectionId) {
    contentSections.forEach(section => {
        section.classList.toggle("active", section.id === sectionId);
    });
    sidebarLinks.forEach(link => {
        link.classList.toggle("active", link.dataset.section === sectionId);
    });
}

sidebarLinks.forEach(link => {
    link.addEventListener("click", () => showSection(link.dataset.section));
});

document.querySelectorAll(".view-button[data-section]").forEach(button => {
    button.addEventListener("click", () => showSection(button.dataset.section));
});

function setMessage(element, message, isError) {
    element.textContent = message;
    element.hidden = false;
    element.classList.toggle("error", isError);
}

const budgetForm = document.getElementById("budgetForm");
if (budgetForm) {
    const success = document.getElementById("requestSuccess");
    const error = document.getElementById("requestError");

    budgetForm.addEventListener("reset", () => {
        setTimeout(() => {
            budgetForm.querySelectorAll(
                'input[type="text"], input[type="number"], input[type="date"]'
            ).forEach(input => { input.value = ""; });
        }, 0);
        success.hidden = true;
        error.hidden = true;
    });

    budgetForm.addEventListener("submit", async event => {
        event.preventDefault();
        success.hidden = true;
        error.hidden = true;

        if (!budgetForm.checkValidity()) {
            setMessage(error, "Please fill out all required fields correctly.", true);
            budgetForm.reportValidity();
            return;
        }

        const submitButton = budgetForm.querySelector('button[type="submit"]');
        submitButton.disabled = true;
        try {
            const formData = new FormData();
            formData.set("department", document.getElementById("department").value.trim());
            formData.set("purpose", document.getElementById("purpose").value.trim());
            formData.set("amount", document.getElementById("amount").value);
            formData.set("dateNeeded", document.getElementById("dateNeeded").value.trim());
            for (const file of document.getElementById("documents").files) {
                formData.append("documents", file);
            }

            const response = await fetch("/api/budget-requests", {
                method: "POST",
                credentials: "same-origin",
                body: formData
            });
            const body = await response.json();
            if (!response.ok) throw new Error(body.error || "Unable to submit the budget request.");

            budgetForm.reset();
            setMessage(
                success,
                `Request ${body.request.id} was submitted and is pending administrator review.`,
                false
            );
            document.querySelector(".request-scroll").scrollTop = 0;
        } catch (submitError) {
            setMessage(error, submitError.message, true);
        } finally {
            submitButton.disabled = false;
        }
    });
}

const cashForm = document.getElementById("cashAdvanceForm");
if (cashForm) {
    const success = document.getElementById("cashAdvanceSuccess");
    const error = document.getElementById("cashAdvanceError");

    cashForm.addEventListener("submit", async event => {
        event.preventDefault();
        success.hidden = true;
        error.hidden = true;

        const originalAdvance = Number(document.getElementById("originalAdvance").value);
        const totalExpenses = Number(document.getElementById("totalExpenses").value);
        const cashReturned = Number(document.getElementById("cashReturned").value);

        if (Math.abs((totalExpenses + cashReturned) - originalAdvance) > 0.001) {
            setMessage(error, "Total expenses plus cash returned must equal the original advance.", true);
            return;
        }

        const submitButton = cashForm.querySelector('button[type="submit"]');
        submitButton.disabled = true;
        try {
            const formData = new FormData();
            formData.set("department", document.getElementById("cashDepartment").value.trim());
            formData.set("purpose", document.getElementById("cashPurpose").value.trim());
            formData.set("originalAdvance", originalAdvance);
            formData.set("totalExpenses", totalExpenses);
            formData.set("cashReturned", cashReturned);
            for (const file of document.getElementById("cashDocuments").files) {
                formData.append("documents", file);
            }

            const response = await fetch("/api/cash-advances", {
                method: "POST",
                credentials: "same-origin",
                body: formData
            });
            const body = await response.json();
            if (!response.ok) throw new Error(body.error || "Unable to submit the cash advance return.");

            cashForm.reset();
            setMessage(
                success,
                `Return ${body.advance.id} was submitted for administrator verification.`,
                false
            );
        } catch (submitError) {
            setMessage(error, submitError.message, true);
        } finally {
            submitButton.disabled = false;
        }
    });
}
