// ================================================================
// FILE: student-profile-data.js
// Purpose: This file loads profile information from the server and displays it on the page.
// The comments below explain the main functions and browser actions.
// ================================================================

// Loads the signed-in student's read-only profile details.
// Run this page setup after the HTML document has finished loading.
document.addEventListener("DOMContentLoaded", async function() {
    const message = document.getElementById("profileMessage");

    try {
        const result = await Api.request("/api/students/me");
        const student = result.student;
        const fields = {
            fullName: student.fullName,
            studentNo: student.studentNo,
            email: student.email,
            address: student.address,
            contactNo: student.contactNo,
            courseProgram: student.courseProgram,
            department: student.department,
            programName: student.programName,
            yearLevel: student.yearLevel
                ? `${student.yearLevel}${student.yearLevel === 1 ? "st" : student.yearLevel === 2 ? "nd" : student.yearLevel === 3 ? "rd" : "th"} Year`
                : null
        };
        const welcomeName = document.getElementById("studentWelcomeName");
        if (welcomeName && student.fullName) {
            welcomeName.textContent = student.fullName;
        }
        for (const [field, value] of Object.entries(fields)) {
            const element = document.querySelector(`[data-student-field="${field}"]`);
            if (element) element.textContent = value || "Not provided";
        }
    } catch (error) {
        if (message) message.textContent = error.message;
    }
});
