## Problem Statement

I need to build a Pricing Prototype that helps me understand the pricing domain of a money transfer company and demonstrate that knowledge. Pricing Prototype needs to replicate the pricing module of a typical money transfer product.

Main objective of Pricing Prototype is to conduct pricing experiments that allow to forecast how changes in money transfer fees will impact user behaviour and resulting revenue.

Secondary objective is to place prototype on Github to be able to showcase the AI skills.

## Goal and Success Metric

Goal: Showcase knowledge of the pricing product area in a money transfer company.  
Success metric: the prototype demonstrates the full pricing loop end to end, from segment to pre-registered experiment to an honest readout.

## Use Cases

The prototype should allow to achieve the following:

1. Generate data for experiments:  
   1. Customers;  
   2. Transfers.  
2. Split customers into segments according to k-prototypes technique.  
3. Plan and run a pricing experiment for a selected segment or it’s part.  
4. Pricing experiment to be run as a simulation of customer transfer activity in response to fee change.  
5. View results of the experiment to assess the outcome.

## Requirements

1. Ability to generate synthetic data:  
   1. Customer data:  
      1. Full Name;  
      2. Email;  
      3. Registration address;  
      4. Gender;  
      5. Age;  
      6. Nationality;  
      7. Monthly income.  
   2. Transfer data:  
      1. Amount of transfer;  
      2. Recipient address;  
      3. Transfer fee.  
   3. Pricing data:  
      1. Price per Country-Country combination as a percentage of transfer value.  
2. Ability to split existing customers into segments based on the following data:  
   1. Customer data;  
   2. Transfer data;  
   3. Average transfer value;  
   4. Transfer frequency;  
   5. Time since last transfer.  
3. Ability to CRUD segments:  
   1. Ability to define a name of segment;  
   2. Ability to define a set of rules for a segment;  
   3. Rules are represented as a set of definitions: attribute, logical expression, value.  
4. Segments are represented on the dashboard that contains:  
   1. Customer base summary;  
   2. List of segments;  
   3. Venn diagram to represent segments.  
5. Ability to use k-prototypes technique to split customer into segments:  
   1. Ability to create segments from clusters;  
   2. Ability to visualise clusters as Venn diagrams.  
6. Ability to run a pricing experiment:  
   1. Ability to define a set of segments that experiment should run on:  
   2. Ability to specify if the experiment should run for the full segment or a part of it;  
   3. Ability to define pricing within the experiment. Default pricing is visible for comparison.  
   4. Ability to define duration of the experiment;  
   5. Experiment is run as a simulation of transfers of customers within selected segments in the response of pricing change;  
   6. Behaviour of customers is defined according to a mathematical model that is based on the following attributes with weights:  
      1. Customer transfer history;  
      2. Customer pricing tolerance;  
      3. Old price;  
      4. New price;  
      5. Random factor.  
   7. Ability to observe the results of experiment and compare the results with:  
      1. Behaviour of the same customer group before the change;  
      2. Behaviour of the customer from the same segment that didn’t get a pricing increase.

## Solution Overview

Main parts:

1. Customer data seeding script;  
2. Segmentation CRUD;  
3. Segmentation visualisation;  
4. K-prototypes functionality with visualisation;  
5. Experiment CRUD;  
6. Behaviour simulation logic;  
7. Experiment results visualisation: numeric and in the form of graphs.

Main screens:

1. Customers list;  
2. Transfers list;  
3. Pricing list;  
4. Segments dashboard and list;  
5. Segment edit;  
6. K-prototypes screen with visualisation;  
7. Experiments dashboard with list;  
8. Experiment edit;  
9. Experiment results visualisation.

## Tech stack

To be selected in conversation with Claude Code.  
Development will be done from scratch, thus first step will include environment setup.

## AI Agent Guidelines

1. Review the scope, consider it as a high level guidance. Feel free to challenge any point.

