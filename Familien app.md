An application that has all the features that my family uses - tailored to what makes sense for my family.

## General
Code should be in english, language should be Danish.

We are 5 people in my family, 2 adults (Martin and Emilie) and 3 kids (Birka, Ronja and Erik). 
# Features

## Calendar
Should integrate to Google Calendar. MVP should only be able to read calendar, and display upcoming events (we have a dedicated family calendar for this). 

Non-MVP will be adding things to calendar, perhaps from other sources (such as Aula, see below).

## Shopping list / Todo's
If possible (and if it works well), integrate Google Keep into the app - most importantly a single list for shopping, but would also be fine if there's support for multiple lists.

## Aula
Integrate to Aula - Show latest messages from Aula. If possible, use Claude to read events from messages and events, and suggest adding them to the Calendar. We have two kids on Aula, and at some point there will be a third.

## Login
Use keycloak for login - one login for each adult family member. Just use a simple username/password prompt.

## Tech

I'd like to use Aspire.NET for the backend, with a react frontend using tailwind. But i need some guidance on this, because I'd like the hosting to be free if possible (ie using Vercel). If thats not really possible with Aspire.NET, i should probably to with a next.js setup.

Database might not be needed if all integrations are external, but it might be relevant to add one at some point.



