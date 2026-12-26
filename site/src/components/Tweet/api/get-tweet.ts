import type { Tweet } from './types/index.js'
import tweets from '../tweets.json'

/**
 * Gets a tweet from `tweets.json`. These used to be fetched at build time, but X restricted its
 * syndication API to its own widgets. Only includes the fields we render.
 */
export function getTweet(id: string): Tweet {
	const tweet = (tweets as unknown as Record<string, Tweet>)[id]
	if (!tweet) throw new Error(`Tweet ${id} not found in tweets.json`)
	return tweet
}
