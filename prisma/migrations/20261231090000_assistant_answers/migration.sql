CREATE TABLE "assistant_answers" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "assistant_answers_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "assistant_answers_key_key" ON "assistant_answers"("key");
