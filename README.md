# 🧮 HAF-BET Code

This repository contains all the code and data required to reproduce the results presented in the paper:

“Application of the Alinaghipour–Falamaki Theory to Mesoporous Materials: Algorithm and Computational Code,”
published in Langmuir.
DOI: https://doi.org/10.1021/acs.langmuir.5c05120

The algorithms and computational framework were originally developed by Kiarash Hanifi and Cavus Falamaki.

The HAF-BET code is compatible with both MATLAB and GNU Octave, and is used to calculate the specific surface area (SSA) and surface energy parameter (C) of mesoporous materials based on the Alinaghipour–Falamaki theory. 

## **Inputs and Outputs** 
Input:  desorption isotherm <br>
Outputs: specific surface area (SSA), surface energy parameter (C) 

## **How to Run**

1. **Prepare the Desorption Isotherm Data**
   Obtain a **real desorption isotherm** of a mesoporous material.
   Your data must include:
   - at least **one pressure ratio** (`P/P₀`) **below 0.08**,
   - at least one **within 0.08–0.16**, and
   - at least one **above 0.965**.

2. **Put the Data in an Excel File**
   Use two columns: **(A)** relative pressure (`P/P₀`) and **(B)** adsorbed volume (cm³/g).
   A header row is allowed. You can download **`test.xlsx`** from the website as a template.

3. **Open the Online Calculator**
   👉 **[https://kiarash-hanifi.github.io/HAF-BET/](https://kiarash-hanifi.github.io/HAF-BET/)**

4. **Drag and Drop Your File**
   Drop your Excel file onto the upload box (or click *browse*). That's it: there is no need to rename the file, install anything, or run any code.

5. **Read the Results**
   The calculator shows the **specific surface area (SSA)**, the **surface energy parameter (C)** and the **R²** of the C regression, together with the regression plot, for both surface types:
   - **Concave** curvature: porous materials (e.g., *SBA-15*, *KIT-6*, *MCM-48*).
   - **Convex** curvature: dense materials (e.g., *spherical* or *rod-like* particles).

   All calculations run in your browser; your data is never uploaded to a server.

<details>
<summary><b>Prefer to run the MATLAB / GNU Octave code instead?</b></summary>

1. Save your data as **`Isotherm.xlsx`** (the provided file can be used as a template).
2. From the **`Codes`** folder, open the **`MATLAB`** or **`Octave`** subfolder and download **`HAF_BET_main_code.m`** (concave) or **`HAF_BET_convex_version.m`** (convex).
3. Put **`Isotherm.xlsx`** in the same folder as the `.m` file and run the script. It prints the SSA and C.

</details>

## **Notes**
Please note that the code is based on using Nitrogen as an adsorbate at 77 K, and the physical properties of Nitrogen are specified at the beginning of the code. If any other gas is used, such as argon, the physical properties and temperature should be tailored to the experimental conditions of the isotherm derivation.




