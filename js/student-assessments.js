// ================================================================
// FILE: student-assessments.js
// Purpose: This file loads term assessments and lets a student pay an unpaid balance.
// The comments below explain the main functions and browser actions.
// ================================================================

// Loads the signed-in student's profile and assessments, and links unpaid
// balances to the secure checkout.
// Run this page setup after the HTML document has finished loading.
document.addEventListener("DOMContentLoaded", async function() {
    const assessmentList = document.getElementById("assessmentList");
    const assessmentMessage = document.getElementById("assessmentMessage");
    if (!assessmentList) return;

    const peso = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });

    try {
        const result = await Api.request("/api/students/me");
        const student = result.student;
        const profileValues = {
            fullName: student.fullName,
            studentNo: student.studentNo,
            email: student.email,
            address: student.address,
            contactNo: student.contactNo,
            courseProgram: student.courseProgram,
            yearLevel: student.yearLevel ? `${student.yearLevel}${student.yearLevel === 1 ? "st" : student.yearLevel === 2 ? "nd" : student.yearLevel === 3 ? "rd" : "th"} Year` : null
        };
        for (const [field, value] of Object.entries(profileValues)) {
            const element = document.querySelector(`[data-student-field="${field}"]`);
            if (element) element.textContent = value || "Not provided";
        }
    } catch (error) {
        const profileMessage = document.getElementById("profileMessage");
        if (profileMessage) profileMessage.textContent = error.message;
    }

    try {
        const result = await Api.request("/api/assessments/me");
        assessmentList.replaceChildren();
        if (!result.assessments.length) {
            const empty = document.createElement("p");
            empty.textContent = "There are no term assessments for your profile yet.";
            assessmentList.append(empty);
            return;
        }

        for (const assessment of result.assessments) {
            const card = document.createElement("article");
            card.className = "assessment-card";
            const title = document.createElement("h3");
            title.textContent = `${assessment.academicYear} - ${assessment.semester}`;
            const status = document.createElement("p");
            status.textContent = `Status: ${assessment.status === "paid" ? "Paid" : "Unpaid"}`;
            const items = document.createElement("ul");
            for (const item of assessment.items) {
                const line = document.createElement("li");
                line.textContent = `${item.category} — ${item.description}: ${peso.format(item.amountCents / 100)}`;
                items.append(line);
            }
            const total = document.createElement("p");
            total.className = "assessment-total";
            total.textContent = `Total: ${peso.format(Number(assessment.totalCents) / 100)}`;
            card.append(title, status, items, total);
            if (assessment.status === "unpaid") {
                const pay = document.createElement("button");
                pay.type = "button";
                pay.textContent = "Pay this assessment with GCash";
                pay.addEventListener("click", function() {
                    window.location.assign(`payment.html?assessmentId=${encodeURIComponent(assessment.id)}`);
                });
                card.append(pay);
            }
            assessmentList.append(card);
        }
    } catch (error) {
        assessmentMessage.textContent = error.message;
        assessmentList.replaceChildren();
    }
});
